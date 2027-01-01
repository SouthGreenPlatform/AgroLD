"""
External REST integrations used to enrich AgroLD entities.

Replaces agrold.webservices.dao.ExternalServices:
- EuropePMC: publications matching a gene/protein label.
- Gramene: GO/PO/TO ontology annotations for a gene.
"""
from __future__ import annotations

import logging

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT = 15


def get_publications_from_europepmc_by_label(label: str) -> list[dict]:
    """Search EuropePMC for publications referencing the given label.

    Mirrors ExternalServices.getPublicationsFromEBIEuropePMCByLabel, but
    consumes EuropePMC's native JSON response instead of hand-parsing XML.
    """
    params = {
        "query": f"{label} sort_date:y",
        "pageSize": 100,
        "format": "json",
    }
    try:
        response = requests.get(settings.EUROPEPMC_SERVICE_URL, params=params, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
    except requests.RequestException:
        logger.exception("EuropePMC lookup failed for label %r", label)
        return []

    data = response.json()
    return data.get("resultList", {}).get("result", [])


def sort_publications_by_year_desc(publications: list[dict]) -> list[dict]:
    """Mirrors Utils.sortJSONArray(..., "pubYear", false)."""
    return sorted(publications, key=lambda pub: pub.get("pubYear", ""), reverse=True)


def get_publications_from_europepmc_by_pmids(pmids) -> list[dict]:
    """Fetch publication metadata from EuropePMC for a batch of PubMed ids.

    Looks papers up by their known PMID (EXT_ID), not a free-text label
    search: the ids come from AgroLD's own dcterms:references triples, so
    this returns exactly the publications AgroLD links to, with the same
    doi/authorString/title/journalTitle/pubYear shape the frontend expects.
    """
    pmids = sorted(set(pmids))
    if not pmids:
        return []
    params = {
        "query": "EXT_ID:(" + " OR ".join(pmids) + ") AND SRC:MED",
        "pageSize": len(pmids),
        "format": "json",
    }
    try:
        response = requests.get(settings.EUROPEPMC_SERVICE_URL, params=params, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
    except requests.RequestException:
        logger.exception("EuropePMC lookup failed for PMIDs %r", pmids)
        return []

    data = response.json()
    return data.get("resultList", {}).get("result", [])


def get_onto_terms_associated_with_gene_gramene(gene_id: str) -> list[dict]:
    """Fetch GO/PO/TO annotations for a gene from the Gramene REST API.

    Mirrors ExternalServices.getOntoTermsAssociatedWithGene.
    """
    url = settings.GRAMENE_GENES_URL
    params = {"q": gene_id, "bedFeature": "gene", "bedCombiner": "canonical"}
    try:
        response = requests.get(url, params=params, timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
    except requests.RequestException:
        logger.exception("Gramene lookup failed for gene %r", gene_id)
        return []

    try:
        results = response.json()
    except ValueError:
        return []

    for entry in results:
        if str(entry.get("_id", "")).lower() != gene_id.lower():
            continue
        annotations = entry.get("annotations", {})
        # A gene commonly carries more than one ontology's worth of
        # annotations at once (confirmed live: AT4G08920 has both GO and PO
        # entries) -- merge all three instead of returning on the first
        # non-empty one, which used to silently drop the rest.
        merged: list[dict] = []
        for onto in ("GO", "PO", "TO"):
            if onto in annotations:
                merged.extend(annotations[onto].get("entries", []))
        return merged
    return []
