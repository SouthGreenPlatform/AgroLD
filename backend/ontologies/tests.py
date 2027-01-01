from unittest.mock import patch

from django.test import SimpleTestCase

from ontologies.dao import _get_onto_terms_associated_with_gene_sparql


class OntoTermsAssociatedWithGeneSparqlTests(SimpleTestCase):
    """_get_onto_terms_associated_with_gene_sparql bridges gene ->
    sio:SIO_010078 -> protein -> (any relation) -> GO/PO/TO term, since
    the gene itself never carries these relations directly (confirmed
    live, see the function's own docstring)."""

    def test_returns_rows_from_execute_select(self):
        rows = [
            {"id": "GO:0005634", "name": "nucleus", "namespace": "cellular_component", "def": "..."},
        ]
        with patch("ontologies.dao.execute_select", return_value=rows) as mock_exec:
            result = _get_onto_terms_associated_with_gene_sparql("AT4G08920")

        self.assertEqual(result, rows)
        query = mock_exec.call_args[0][0]
        self.assertIn("sio:SIO_010078", query)
        self.assertIn("/obo/(GO|PO|TO)_", query)
        self.assertIn("PREFIX gene:<http://purl.agrold.org/resource/AT4G08920>", query)

    def test_empty_result_for_gene_with_no_bridge(self):
        with patch("ontologies.dao.execute_select", return_value=[]):
            result = _get_onto_terms_associated_with_gene_sparql("LOC_Os01g62510")

        self.assertEqual(result, [])
