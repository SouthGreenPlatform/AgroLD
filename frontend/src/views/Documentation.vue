<script setup lang="js">
import ArianThread from '@/components/shared/ArianThread.vue';
import { SPECIES } from '@/assets/scripts/species';

// Totals derived from SPECIES (the species/group selector's shared data)
// instead of hard-coded, so this table can't drift from the selector.
const speciesTotals = {
  genes: SPECIES.reduce((sum, s) => sum + s.genes, 0),
  transcripts: SPECIES.reduce((sum, s) => sum + s.transcripts, 0),
  proteins: SPECIES.reduce((sum, s) => sum + s.proteins, 0),
  transcriptionFactors: SPECIES.reduce((sum, s) => sum + (s.transcriptionFactors ?? 0), 0)
};

function formatCount(n) {
  return n === null ? '–' : n.toLocaleString('en-US');
}

$(document).ready(function () {
  $(".checkMe").click(function (e) {
    $('.checkMe').removeClass('fkfk');
    $(this).addClass('fkfk');
    let tag = $(this).attr("href");
    let the_element = "h4#" + tag.replace('#', '');
    $('html, body').animate({
      scrollTop: $(the_element).offset().top - 150
    }, 'slow');
  });
});

</script>

<template>
  <div id="wrapper" class="toggled">

    <div id="sidebar-wrapper" style="top: 8.2rem;">
      <ul class="sidebar-nav">
        <li class="sidebar-brand user-ban">
          <div class="col-md-12">
            <img class="docu" src="/images/docu.png">
          </div>
        </li>
        <li>
          <a href="#species" class="fkfk checkMe"> <i class="fa fa fa-circle-o"></i>&nbsp;&nbsp;Species</a>
        </li>
        <li>
          <a href="#ontologies" class="checkMe"> <i class="fa fa-code-fork"></i>&nbsp;&nbsp;Ontologies</a>
        </li>
        <li>
          <a href="#sources" class="checkMe"> <i class="fa fa-database"></i>&nbsp;&nbsp;Data sources</a>
        </li>
        <li>
          <a href="#graphs" class="checkMe"> <i class="fa fa-circle-o-notch"></i>&nbsp;&nbsp;Graphs names</a>
        </li>
        <li>
          <a href="#uri" class="checkMe"> <i class="fa fa-ellipsis-h"></i>&nbsp;&nbsp;URIs</a>
        </li>
      </ul>
    </div>
    <ArianThread>
      <template #baseText>
        Help
      </template>
      <template #nextText>
        Documentation
      </template>
    </ArianThread>
    <div class="foowrap">
      <div class="container main">
        <p>This page provides a summary on the species, data sources and URI patterns.</p>
        <h4 class="dib" id="species">Species integrated in AgroLD:</h4>
        <p>AgroLD integrates 51 species and the number of entities available for each (public endpoint, December
          2026 release). Proteins include Ensembl translations and UniProtKB entries. Transcription factors are
          those listed by PlantTFDB; "–" means that PlantTFDB has no entry for the species. For rice, genes are
          those of Ensembl; the graph also types as genes the 55,801 MSU genes and 6,755 RAP-DB identifiers absent
          from Ensembl that come with the RAP-DB to MSU correspondence, and the 23,385 Oryzabase entries.</p>
        <table class="tg">
          <thead>
            <tr>
              <th>Species</th>
              <th>NCBI taxon</th>
              <th>Genes</th>
              <th>Transcripts</th>
              <th>Proteins</th>
              <th>Transcription factors</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in SPECIES" :key="s.taxonId">
              <td><i>{{ s.name }}</i></td>
              <td>{{ s.taxonId }}</td>
              <td class="tg-num">{{ formatCount(s.genes) }}</td>
              <td class="tg-num">{{ formatCount(s.transcripts) }}</td>
              <td class="tg-num">{{ formatCount(s.proteins) }}</td>
              <td class="tg-num">{{ formatCount(s.transcriptionFactors) }}</td>
            </tr>
            <tr>
              <td><b>Total ({{ SPECIES.length }} species)</b></td>
              <td></td>
              <td class="tg-num"><b>{{ formatCount(speciesTotals.genes) }}</b></td>
              <td class="tg-num"><b>{{ formatCount(speciesTotals.transcripts) }}</b></td>
              <td class="tg-num"><b>{{ formatCount(speciesTotals.proteins) }}</b></td>
              <td class="tg-num"><b>{{ formatCount(speciesTotals.transcriptionFactors) }}</b></td>
            </tr>
          </tbody>
        </table>
        <h4 class="dib" id="ontologies">Ontologies in AgroLD:</h4>
        <p>The OWL versions of the ontologies have been loaded to AgroLD. The original namespaces and URIs
          have been retained.
        </p>
        <table border="1" class="tg">
          <thead>
            <tr>
              <th>Ontology</th>
              <th>Website</th>
              <th>Example(s)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Gene Ontology (GO)</td>
              <td><a href="http://geneontology.org/" target="_blank">http://geneontology.org/</a></td>
              <td><a href="http://purl.obolibrary.org/obo/GO_0008150"
                  target="_blank">http://purl.obolibrary.org/obo/GO_0008150</a></td>
            </tr>
            <tr>
              <td>Plant Ontology (PO)</td>
              <td rowspan="2"><a href="http://planteome.org/" target="_blank">http://planteome.org/</a></td>
              <td><a href="http://purl.obolibrary.org/obo/PO_0025131"
                  target="_blank">http://purl.obolibrary.org/obo/PO_0025131</a></td>
            </tr>
            <tr>
              <td>Plant Trait Ontology (TO)</td>
              <td><a href="http://purl.obolibrary.org/obo/TO_0000387"
                  target="_blank">http://purl.obolibrary.org/obo/TO_0000387</a></td>
            </tr>
            <tr>
              <td>Sequence Ontology (SO)</td>
              <td rowspan="3"><a href="http://www.berkeleybop.org/ontologies/"
                  target="_blank">http://www.berkeleybop.org/ontologies/</a></td>
              <td><a href="http://purl.obolibrary.org/obo/SO_0000104"
                  target="_blank">http://purl.obolibrary.org/obo/SO_0000104</a></td>
            </tr>
            <tr>
              <td>Phenotype and Attribute Ontology (PATO)</td>
              <td><a href="http://purl.obolibrary.org/obo/PATO_0000462"
                  target="_blank">http://purl.obolibrary.org/obo/PATO_0000462</a></td>
            </tr>
            <tr>
              <td>NCBI Taxonomy</td>
              <td><a href="http://purl.obolibrary.org/obo/NCBITaxon_4565"
                  target="_blank">http://purl.obolibrary.org/obo/NCBITaxon_4565</a></td>
            </tr>
            <tr>
              <td>Relations Ontology (RO)</td>
              <td><a href="https://obofoundry.org/ontology/ro.html" target="_blank">https://obofoundry.org/ontology/ro.html</a></td>
              <td><a href="http://purl.obolibrary.org/obo/RO_0002350"
                  target="_blank">http://purl.obolibrary.org/obo/RO_0002350</a></td>
            </tr>
            <tr>
              <td>FALDO (genomic feature locations)</td>
              <td><a href="https://github.com/JervenBolleman/FALDO" target="_blank">https://github.com/JervenBolleman/FALDO</a></td>
              <td><a href="http://biohackathon.org/resource/faldo#begin"
                  target="_blank">http://biohackathon.org/resource/faldo#begin</a></td>
            </tr>
            <tr>
              <td>Semanticscience Integrated Ontology (SIO)</td>
              <td><a href="http://sio.semanticscience.org/" target="_blank">http://sio.semanticscience.org/</a></td>
              <td><a href="http://semanticscience.org/resource/SIO_010078"
                  target="_blank">http://semanticscience.org/resource/SIO_010078</a></td>
            </tr>
          </tbody>
        </table>
        <h4 class="dib" id="sources">Data sources in AgroLD:</h4>
        <p>Data sources integrated in AgroLD, December 2026 release.</p>
        <table class="tg">
          <thead>
            <tr>
              <th>Data source</th>
              <th>Version</th>
              <th>Information integrated</th>
              <th>Species</th>
              <th>Ontologies and vocabularies</th>
              <th>Pipeline</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Ensembl Plants core</td>
              <td>release 63</td>
              <td>Genes, transcripts, exons, proteins, genomic positions, cross-references</td>
              <td>All 51</td>
              <td>SO</td>
              <td>ensembl_rdf</td>
            </tr>
            <tr>
              <td>Ensembl Compara</td>
              <td>release 63</td>
              <td>Pairwise orthologs and paralogs</td>
              <td>All 51</td>
              <td>SIO</td>
              <td>ensembl_rdf</td>
            </tr>
            <tr>
              <td>UniProtKB Swiss-Prot and TrEMBL</td>
              <td>December 2026</td>
              <td>Proteins, function, keywords, interactions, publications</td>
              <td>All 51</td>
              <td>GO, ECO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>InterPro</td>
              <td>December 2026</td>
              <td>Protein families, domains, GO mappings</td>
              <td>All</td>
              <td>GO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>PlantTFDB and PlantRegMap</td>
              <td>v5.0</td>
              <td>TF families, TF–target regulations</td>
              <td>36 species</td>
              <td>RO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>STRING</td>
              <td>v12.5</td>
              <td>Functional protein associations (combined score ≥ 800)</td>
              <td>40 species</td>
              <td>RO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>RiceNet</td>
              <td>v2</td>
              <td>Coexpression, PPI, phylogenetic profile and gene neighbourhood networks, gold-standard pairs</td>
              <td><i>O. sativa</i></td>
              <td>RO, INO, SO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>Oryzabase</td>
              <td>December 2026</td>
              <td>Genes, symbols, traits, references</td>
              <td><i>O. sativa</i></td>
              <td>GO, PO, TO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>QTARO</td>
              <td>December 2026</td>
              <td>Trait-associated genes and QTLs</td>
              <td><i>O. sativa</i></td>
              <td>FALDO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>RAP-DB</td>
              <td>February 2026</td>
              <td>RAP to MSU gene correspondence (<code>skos:closeMatch</code>)</td>
              <td><i>O. sativa</i></td>
              <td>SO, FALDO</td>
              <td>AgroLD_ETL</td>
            </tr>
            <tr>
              <td>OBO ontologies</td>
              <td>December 2026</td>
              <td>Ontology terms and hierarchies</td>
              <td>All</td>
              <td>GO, PO, TO, SO, PATO, RO</td>
              <td>direct load</td>
            </tr>
            <tr>
              <td>NCBI Taxonomy</td>
              <td>December 2026</td>
              <td>Taxonomic classification</td>
              <td>All</td>
              <td>NCBI Taxonomy</td>
              <td>direct load</td>
            </tr>
          </tbody>
        </table>
        <h4 class="dib" id="graphs">Graph Names:</h4>
        <p>The RDF graphs share a common name-space: <a href="http://purl.agrold.org/graph/"
            target="_blank">http://purl.agrold.org/graph/</a> (December 2026 release).</p>
        <p>Each of the 51 species has its own graph, under <i>graph/species/</i> followed by its NCBI taxon ID
          (e.g. <i>http://purl.agrold.org/graph/species/3702</i> for <i>Arabidopsis thaliana</i>, taxon 3702) — see
          the <a href="#species">Species</a> table above for the full list of taxon IDs. A handful of graphs are
          shared across all species:</p>
        <ul>
          <li>http://purl.agrold.org/graph/go</li>
          <li>http://purl.agrold.org/graph/po</li>
          <li>http://purl.agrold.org/graph/to</li>
          <li>http://purl.agrold.org/graph/so</li>
          <li>http://purl.agrold.org/graph/pato</li>
          <li>http://purl.agrold.org/graph/ro</li>
          <li>http://purl.agrold.org/graph/ncbitaxon</li>
          <li>http://purl.agrold.org/graph/interpro</li>
          <li>http://purl.agrold.org/graph/agrold.schema</li>
        </ul>
        <h4 class="dib" id="uri">URIs:</h4>
        <p>To make AgroLD Linked Data compliant, de-referenceable stable URIs provided by Identifiers.org
          (<a href="http://identifiers.org/" target="_blank">http://identifiers.org/</a>), Ontobee (<a
            href="http://www.ontobee.org" target="_blank">www.ontobee.org</a>)
          and canonical stable URIs provided UniprotKB are used.
        </p>
        <p>Datasets that are not included in these registries, new URIs were minted the identifiers for these datasets
          take the
          form:
          <span>http://purl.agrold.org/<b>[resource_namespace]</b>/<b>[identifier]</b></span>
          <b>Example:</b><br>
          <i>http://purl.agrold.org/<b>resource</b>/<b>AT4G18390</b></i>
        </p>
        <p>
          Similarly, properties, would be of the form:
          <span>http://purl.agrold.org/<b>[vocabulary]</b>/<b>[property]</b></span>
          <b>Example:</b><br>
          <i>http://purl.agrold.org/<b>vocabulary</b>/<b>classifiedWith</b></i>
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import '@/assets/css/sidebar.css';

.main {
  margin-bottom: 5rem !important;
}

.fkfk {
  background: rgb(255, 255, 255);
}


.foowrap {
  padding-top: 30px;
}

.tg {
  border-collapse: collapse;
  border-spacing: 0;
  border: 3px;
}

.tg td {
  font-family: Arial, sans-serif;
  font-size: 14px;
  padding: 10px 5px;
  border-style: solid;
  border-width: 1px;
  overflow: hidden;
  word-break: normal;
}

.tg th {
  font-weight: bold;
  font-family: Arial, sans-serif;
  font-size: 14px;
  padding: 10px 5px;
  border-style: solid;
  border-width: 1px;
  overflow: hidden;
  word-break: normal;
}

.tg .tg-s6z2 {
  text-align: center
}

.tg .tg-num {
  text-align: right;
}

div.fixed {
  position: fixed;
  left: inherit;
  padding: 3px;
  width: 15%;
  background-color: white;
  border-radius: 5px;
  border: 2px solid #3cb0fd !important;
}

div.fixed a {
  text-decoration: none;
  font-size: 16px;
}

div.fixed a:hover {
  font-weight: bold;
}

div.fixed li:hover {
  background-color: #DCE3DF;
}

div.fixed li {
  list-style-type: none;
}

div.fixed li:before {
  content: "\A4\ ";
}

div.main {}

div.main thead tr {
  color: #ffffff;
  background-color: #2671A2;
}

@media (max-width: 1024px) {
  #sidebar-wrapper {
    display: none;
  }
}
</style>
