"""Unit tests for the SPARQL-injection guards in sparql_safety.py and
sparql_client.is_read_only_query. Pure functions, no network/DB — must use
SimpleTestCase: this project has no DATABASES configured (see
config/settings.py), so django.test.TestCase fails at setup."""
import os
from pathlib import Path
from unittest.mock import Mock, patch

from django.test import SimpleTestCase

from core.exceptions import agrold_exception_handler
from core.sparql_client import (
    SparqlQueryError,
    _taxon_graph_filter,
    execute_select,
    execute_select_raw,
    is_read_only_query,
    keyword_search,
)
from core.sparql_safety import (
    SparqlInputError,
    escape_literal,
    parse_taxon_ids,
    token_as_regex,
    validate_iri,
    validate_token,
)


class ValidateTokenTests(SimpleTestCase):
    def test_accepts_known_id_formats(self):
        for value in ["Os01g0100200", "GO:0003824", "P0C127", "qtl.annotations", "1"]:
            self.assertEqual(validate_token(value), value)

    def test_rejects_injection_attempts(self):
        for value in ['"; DROP GRAPH <g> ; "', "a> } ; INSERT { <x", "a b", "", "a\nb"]:
            with self.assertRaises(SparqlInputError):
                validate_token(value)

    def test_rejects_trailing_newline(self):
        # Python's `$` matches just before a trailing "\n", so a naive
        # re.match("...$") would let "GO:0003824\n" through; fullmatch
        # must not.
        with self.assertRaises(SparqlInputError):
            validate_token("GO:0003824\n")


class TokenAsRegexTests(SimpleTestCase):
    def test_escapes_dot_so_it_is_not_a_wildcard(self):
        # validate_token's charset allows '.', but unescaped it's a regex
        # wildcard: "P0.127" must not become a pattern that also matches
        # "P0C127".
        import re as _re

        pattern = token_as_regex("P0.127")
        self.assertIsNone(_re.fullmatch(pattern, "P0C127"))
        self.assertIsNotNone(_re.fullmatch(pattern, "P0.127"))

    def test_round_trips_through_escape_literal_for_sparql_embedding(self):
        # dao.py composes escape_literal(token_as_regex(value)) before
        # embedding the result as a SPARQL string literal (so the
        # backslash added by token_as_regex survives the literal's own
        # escaping) — simulate that round trip at the Python-string level.
        pattern = escape_literal(token_as_regex("GO.0003824") + "$")
        self.assertEqual(pattern, "GO\\\\.0003824$")


class ValidateIriTests(SimpleTestCase):
    def test_accepts_well_formed_iris(self):
        iri = "http://purl.agrold.org/resource/Gene0001"
        self.assertEqual(validate_iri(iri), iri)

    def test_rejects_characters_that_close_the_iriref(self):
        for value in [
            "http://x/> ; INSERT DATA { <http://x/evil> <http://x/p> <http://x/o> }",
            'http://x/"} FILTER(true',
            "http://x/\nfoo",
        ]:
            with self.assertRaises(SparqlInputError):
                validate_iri(value)


class EscapeLiteralTests(SimpleTestCase):
    def test_escapes_quotes_and_backslash(self):
        self.assertEqual(escape_literal('a"b'), 'a\\"b')
        self.assertEqual(escape_literal("a'b"), "a\\'b")
        self.assertEqual(escape_literal("a\\b"), "a\\\\b")

    def test_strips_control_characters(self):
        self.assertEqual(escape_literal("a\nb\tc"), "abc")

    def test_closing_a_double_quoted_literal_is_neutralised(self):
        payload = '" . } } INSERT DATA { <a> <b> <c> } #'
        escaped = escape_literal(payload)
        self.assertNotIn('"', escaped.replace('\\"', ""))


class ParseTaxonIdsTests(SimpleTestCase):
    def test_parses_comma_separated_ids(self):
        self.assertEqual(parse_taxon_ids("3702,4577"), ["3702", "4577"])

    def test_empty_or_none_yields_no_scope(self):
        self.assertEqual(parse_taxon_ids(None), [])
        self.assertEqual(parse_taxon_ids(""), [])

    def test_drops_blank_entries_from_stray_commas_or_spaces(self):
        self.assertEqual(parse_taxon_ids(" 3702 , ,4577,"), ["3702", "4577"])

    def test_rejects_injection_attempts(self):
        for value in ["3702>; INSERT DATA { <a> <b> <c> } ;<", "3702\nDROP GRAPH <g>"]:
            with self.assertRaises(SparqlInputError):
                parse_taxon_ids(value)


class TaxonGraphFilterTests(SimpleTestCase):
    def test_no_scope_yields_no_filter(self):
        self.assertEqual(_taxon_graph_filter(None), "")
        self.assertEqual(_taxon_graph_filter([]), "")

    def test_builds_filter_over_species_graphs(self):
        clause = _taxon_graph_filter(["3702", "4577"])
        self.assertIn("FILTER(?g IN (", clause)
        self.assertIn("<http://purl.agrold.org/graph/species/3702>", clause)
        self.assertIn("<http://purl.agrold.org/graph/species/4577>", clause)

    def test_rejects_injection_even_if_the_caller_forgot_to_validate(self):
        with self.assertRaises(SparqlInputError):
            _taxon_graph_filter(["3702> ; INSERT DATA { <a> <b> <c> } ;<"])


class IsReadOnlyQueryTests(SimpleTestCase):
    def test_accepts_read_only_forms(self):
        for query in [
            "SELECT * WHERE { ?s ?p ?o }",
            "ASK { ?s ?p ?o }",
            "CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }",
            "DESCRIBE <http://example.org/x>",
            "PREFIX ex: <http://example.org/> SELECT ?address WHERE { ?s ex:address ?address }",
        ]:
            self.assertTrue(is_read_only_query(query))

    def test_rejects_update_operations(self):
        for query in [
            "INSERT DATA { <a> <b> <c> }",
            "DELETE WHERE { ?s ?p ?o }",
            "DROP GRAPH <http://example.org/g>",
            "CLEAR GRAPH <http://example.org/g>",
            "LOAD <http://example.org/data.ttl>",
            "SELECT * WHERE { ?s ?p ?o } ; INSERT DATA { <a> <b> <c> }",
        ]:
            self.assertFalse(is_read_only_query(query))


class SettingsSecretKeyAndAllowedHostsTests(SimpleTestCase):
    """config/settings.py must refuse to start in production (DJANGO_DEBUG
    not true) with no real DJANGO_SECRET_KEY/DJANGO_ALLOWED_HOSTS, rather
    than silently falling back to an insecure default -- each scenario is
    exercised in its own subprocess (django.conf.settings is a lazy
    singleton: re-importing it in-process wouldn't re-run settings.py)."""

    def _run_with_env(self, debug, secret_key="", allowed_hosts=""):
        import subprocess
        import sys

        backend_dir = Path(__file__).resolve().parent.parent
        # Every one of these three vars is passed explicitly, secret_key
        # and allowed_hosts included when a scenario wants them "unset"
        # (passed as ""): load_dotenv() in settings.py only ever fills in
        # a key that is *absent* from the subprocess's env, so leaving
        # either of them out here would let the real backend/.env this
        # developer's machine has (whatever it holds) silently answer for
        # it instead of the deliberately empty value this test means to
        # exercise.
        env = {
            "PATH": os.environ.get("PATH", ""),
            "PYTHONDONTWRITEBYTECODE": "1",
            "DJANGO_DEBUG": "true" if debug else "false",
            "DJANGO_SECRET_KEY": secret_key,
            "DJANGO_ALLOWED_HOSTS": allowed_hosts,
        }
        return subprocess.run(
            [sys.executable, "manage.py", "check"],
            cwd=backend_dir,
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )

    def test_refuses_to_start_with_no_secret_key_outside_debug(self):
        result = self._run_with_env(debug=False, allowed_hosts="example.org")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DJANGO_SECRET_KEY", result.stderr)

    def test_refuses_placeholder_secret_key_outside_debug(self):
        result = self._run_with_env(
            debug=False,
            secret_key="change-me-in-production",
            allowed_hosts="example.org",
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DJANGO_SECRET_KEY", result.stderr)

    def test_refuses_to_start_with_no_allowed_hosts_outside_debug(self):
        result = self._run_with_env(debug=False, secret_key="a-real-unique-secret")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DJANGO_ALLOWED_HOSTS", result.stderr)

    def test_starts_with_real_secret_and_hosts_outside_debug(self):
        result = self._run_with_env(
            debug=False, secret_key="a-real-unique-secret", allowed_hosts="example.org"
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_falls_back_to_insecure_defaults_in_debug_mode(self):
        result = self._run_with_env(debug=True)
        self.assertEqual(result.returncode, 0, result.stderr)


class SparqlQueryErrorExposureTests(SimpleTestCase):
    """The internal SPARQL generated by a DAO, and Virtuoso's raw error
    for it, must never reach the client (point 9) -- except for the one
    open passthrough proxy, where the query is the client's own."""

    def test_default_hides_detail(self):
        self.assertFalse(SparqlQueryError("internal query text").expose_detail)

    def test_opted_in_exposes_detail(self):
        self.assertTrue(SparqlQueryError("msg", expose_detail=True).expose_detail)

    def test_handler_hides_detail_by_default(self):
        exc = SparqlQueryError("SELECT ?s WHERE {...} -- internal query text")
        response = agrold_exception_handler(exc, {})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("internal query text", response.data["detail"])

    def test_handler_exposes_detail_when_opted_in(self):
        exc = SparqlQueryError("Virtuoso says: syntax error", expose_detail=True)
        response = agrold_exception_handler(exc, {})
        self.assertEqual(response.status_code, 502)
        self.assertIn("Virtuoso says: syntax error", response.data["detail"])

    @patch("core.sparql_client._client")
    def test_execute_select_wraps_with_hidden_detail(self, mock_client):
        mock_client.return_value.query.return_value.convert.side_effect = RuntimeError("boom")
        with self.assertLogs("core.sparql_client", "ERROR"), self.assertRaises(SparqlQueryError) as ctx:
            execute_select("SELECT * WHERE {?s ?p ?o}")
        self.assertFalse(ctx.exception.expose_detail)

    @patch("core.sparql_client._client")
    def test_execute_select_raw_wraps_with_exposed_detail(self, mock_client):
        mock_client.return_value.query.return_value.convert.side_effect = RuntimeError("boom")
        with self.assertRaises(SparqlQueryError) as ctx:
            execute_select_raw("SELECT * WHERE {?s ?p ?o}")
        self.assertTrue(ctx.exception.expose_detail)


class KeywordSearchEmptyKeywordTests(SimpleTestCase):
    """An empty/whitespace-only keyword used to reach Virtuoso as
    `?o1 bif:contains '("")'`, which it rejects with a 502 and no useful
    detail (point 29) -- now rejected as a 400 before building the query."""

    def test_rejects_empty_keyword(self):
        with self.assertRaises(SparqlInputError):
            keyword_search("", [], page=0, page_size=10)

    def test_rejects_whitespace_only_keyword(self):
        with self.assertRaises(SparqlInputError):
            keyword_search("   ", [], page=0, page_size=10)

    def test_handler_turns_it_into_a_400(self):
        try:
            keyword_search("", [], page=0, page_size=10)
        except SparqlInputError as exc:
            response = agrold_exception_handler(exc, {})
        self.assertEqual(response.status_code, 400)


class GrameneOntoTermsMergeTests(SimpleTestCase):
    """A gene commonly carries more than one ontology's worth of Gramene
    annotations at once (confirmed live: AT4G08920 has both GO and PO
    entries) -- get_onto_terms_associated_with_gene_gramene used to return
    on the first non-empty ontology in ("GO", "PO", "TO"), silently
    dropping the rest."""

    def _mock_response(self, annotations):
        response = Mock()
        response.raise_for_status = Mock()
        response.json.return_value = [{"_id": "AT4G08920", "annotations": annotations}]
        return response

    def test_merges_every_non_empty_ontology(self):
        from core.external_services import get_onto_terms_associated_with_gene_gramene

        annotations = {
            "GO": {"entries": [{"id": "GO:0005634"}]},
            "PO": {"entries": [{"id": "PO:0007098"}, {"id": "PO:0001054"}]},
        }
        with patch("requests.get", return_value=self._mock_response(annotations)):
            results = get_onto_terms_associated_with_gene_gramene("AT4G08920")

        self.assertEqual(
            [r["id"] for r in results], ["GO:0005634", "PO:0007098", "PO:0001054"]
        )

    def test_single_ontology_still_returned(self):
        from core.external_services import get_onto_terms_associated_with_gene_gramene

        annotations = {"TO": {"entries": [{"id": "TO:0000387"}]}}
        with patch("requests.get", return_value=self._mock_response(annotations)):
            results = get_onto_terms_associated_with_gene_gramene("AT4G08920")

        self.assertEqual([r["id"] for r in results], ["TO:0000387"])
