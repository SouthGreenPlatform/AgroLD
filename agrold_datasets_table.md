# Data sources integrated in AgroLD

Data sources integrated in AgroLD. December 2026 release.

| Data source | Version | Information integrated | Species | Ontologies and vocabularies | Pipeline |
|---|---|---|---|---|---|
| Ensembl Plants core | release 63 | Genes, transcripts, exons, proteins, genomic positions, cross-references | All 51 | SO | ensembl_rdf |
| Ensembl Compara | release 63 | Pairwise orthologs and paralogs | All 51 | SIO | ensembl_rdf |
| UniProtKB Swiss-Prot and TrEMBL | December 2026 | Proteins, function, keywords, interactions, publications | All 51 | GO, ECO | AgroLD_ETL |
| InterPro | December 2026 | Protein families, domains, GO mappings | All | GO | AgroLD_ETL |
| PlantTFDB and PlantRegMap | v5.0 | TF families, TF–target regulations | 36 species | RO | AgroLD_ETL |
| STRING | v12.5 | Functional protein associations (combined score ≥ 800) | 40 species | RO | AgroLD_ETL |
| RiceNet | v2 | Coexpression, PPI, phylogenetic profile and gene neighbourhood networks, gold-standard pairs | *O. sativa* | RO, INO, SO | AgroLD_ETL |
| Oryzabase | December 2026 | Genes, symbols, traits, references | *O. sativa* | GO, PO, TO | AgroLD_ETL |
| QTARO | December 2026 | Trait-associated genes and QTLs | *O. sativa* | FALDO | AgroLD_ETL |
| RAP-DB | February 2026 | RAP to MSU gene correspondence (`skos:closeMatch`) | *O. sativa* | SO, FALDO | AgroLD_ETL |
| OBO ontologies | December 2026 | Ontology terms and hierarchies | All | GO, PO, TO, SO, PATO, RO | direct load |
| NCBI Taxonomy | December 2026 | Taxonomic classification | All | NCBI Taxonomy | direct load |
