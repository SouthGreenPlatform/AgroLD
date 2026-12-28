from rest_framework.decorators import api_view
from rest_framework.response import Response

from core.pagination import get_pagination
from core.sparql_safety import parse_taxon_ids

from . import dao


@api_view(["GET"])
def list_proteins(request):
    page, page_size = get_pagination(request)
    return Response(dao.get_proteins(page, page_size))


@api_view(["GET"])
def proteins_by_keyword(request):
    page, page_size = get_pagination(request)
    keyword = request.query_params.get("keyword", "")
    taxon_ids = parse_taxon_ids(request.query_params.get("taxonIds"))
    return Response(dao.get_proteins_by_keyword(keyword, page, page_size, taxon_ids))


@api_view(["GET"])
def proteins_associated_with_onto_id(request):
    page, page_size = get_pagination(request)
    onto_id = request.query_params.get("ontoId", "")
    return Response(dao.get_proteins_id_associated_with_onto_id(onto_id, page, page_size))


@api_view(["GET"])
def proteins_associated_with_qtl(request):
    page, page_size = get_pagination(request)
    qtl_id = request.query_params.get("qtlId", "")
    return Response(dao.get_proteins_associated_with_qtl(qtl_id, page, page_size))


@api_view(["GET"])
def proteins_encoded_by_gene(request):
    page, page_size = get_pagination(request)
    gene_id = request.query_params.get("geneId", "")
    return Response(dao.get_proteins_encoded_by_gene(gene_id, page, page_size))


@api_view(["GET"])
def publications_by_protein_id(request):
    protein_id = request.query_params.get("proteinId", "")
    return Response(dao.get_publications_of_protein_by_id(protein_id))


@api_view(["GET"])
def orthologs_and_paralogs(request):
    page, page_size = get_pagination(request)
    protein_id = request.query_params.get("proteinId", "")
    relation = request.query_params.get("relation")
    return Response(dao.get_orthologs_and_paralogs_of_protein(protein_id, page, page_size, relation))


@api_view(["GET"])
def ppi(request):
    page, page_size = get_pagination(request)
    protein_id = request.query_params.get("proteinId", "")
    min_score_param = request.query_params.get("minScore")
    try:
        min_score = int(min_score_param) if min_score_param not in (None, "") else None
    except ValueError:
        return Response({"error": "Invalid parameter", "detail": "minScore must be an integer"}, status=400)
    return Response(dao.get_protein_protein_interactions(protein_id, page, page_size, min_score))
