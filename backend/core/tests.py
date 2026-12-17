"""Unit tests for the SPARQL-injection guards in sparql_safety.py and
sparql_client.is_read_only_query. Pure functions, no network/DB — must use
SimpleTestCase: this project has no DATABASES configured (see
config/settings.py), so django.test.TestCase fails at setup."""
from django.test import SimpleTestCase

from core.sparql_client import is_read_only_query
from core.sparql_safety import SparqlInputError, escape_literal, validate_iri, validate_token


class ValidateTokenTests(SimpleTestCase):
    def test_accepts_known_id_formats(self):
        for value in ["Os01g0100200", "GO:0003824", "P0C127", "qtl.annotations", "1"]:
            self.assertEqual(validate_token(value), value)

    def test_rejects_injection_attempts(self):
        for value in ['"; DROP GRAPH <g> ; "', "a> } ; INSERT { <x", "a b", "", "a\nb"]:
            with self.assertRaises(SparqlInputError):
                validate_token(value)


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
