from rest_framework.decorators import api_view
from rest_framework.response import Response

from core.pagination import get_pagination
from core.sparql_safety import parse_taxon_ids

from . import dao


@api_view(["GET"])
def list_genes(request):
    page, page_size = get_pagination(request)
    return Response(dao.get_genes(page, page_size))


@api_view(["GET"])
def genes_by_keyword(request):
    page, page_size = get_pagination(request)
    keyword = request.query_params.get("keyword", "")
    taxon_ids = parse_taxon_ids(request.query_params.get("taxonIds"))
    return Response(dao.get_genes_by_keyword(keyword, page, page_size, taxon_ids))


@api_view(["GET"])
def genes_encoding_protein(request):
    page, page_size = get_pagination(request)
    protein_id = request.query_params.get("proteinId", "")
    return Response(dao.get_genes_encoding_protein(protein_id, page, page_size))


@api_view(["GET"])
def genes_by_locus(request):
    page, page_size = get_pagination(request)
    try:
        chromosome_start = int(request.query_params.get("chromosomeStart", ""))
        chromosome_end = int(request.query_params.get("chromosomeEnd", ""))
    except ValueError:
        return Response(
            {"error": "Invalid parameter", "detail": "chromosomeStart/chromosomeEnd must be integers"},
            status=400,
        )
    return Response(
        dao.get_genes_by_locus(
            request.query_params.get("chromosomeNum", ""),
            chromosome_start,
            chromosome_end,
            page,
            page_size,
        )
    )


@api_view(["GET"])
def genes_participating_in_pathway(request):
    page, page_size = get_pagination(request)
    pathway_id = request.query_params.get("pathwayId", "")
    return Response(dao.get_genes_by_pathway_id(pathway_id, page, page_size))


@api_view(["GET"])
def number_of_cds(request):
    page, page_size = get_pagination(request)
    return Response(dao.get_cds_gene(page, page_size))


@api_view(["GET"])
def publications_by_gene_id(request):
    page, page_size = get_pagination(request)
    gene_id = request.query_params.get("geneId", "")
    return Response(dao.get_publications_of_gene_by_id(gene_id, page, page_size))


@api_view(["GET"])
def orthologs_and_paralogs(request):
    page, page_size = get_pagination(request)
    gene_id = request.query_params.get("geneId", "")
    relation = request.query_params.get("relation")
    return Response(dao.get_orthologs_and_paralogs_of_gene(gene_id, page, page_size, relation))


@api_view(["GET"])
def regulators(request):
    page, page_size = get_pagination(request)
    gene_id = request.query_params.get("geneId", "")
    direction = request.query_params.get("direction")
    return Response(dao.get_regulators_and_regulated_genes(gene_id, page, page_size, direction))


@api_view(["GET"])
def see_also(request):
    page, page_size = get_pagination(request)
    gene_uri = request.query_params.get("geneUri", "")
    return Response(dao.get_see_also_by_uri(gene_uri, page, page_size))
