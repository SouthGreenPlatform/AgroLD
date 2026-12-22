<script setup lang="js">
import ArianThread from '@/components/shared/ArianThread.vue';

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
            <tr><td><i>Aegilops tauschii subsp. strangulata</i></td><td>200361</td><td class="tg-num">43,362</td><td class="tg-num">262,643</td><td class="tg-num">472,854</td><td class="tg-num">2,933</td></tr>
            <tr><td><i>Amborella trichopoda</i></td><td>13333</td><td class="tg-num">28,353</td><td class="tg-num">28,353</td><td class="tg-num">54,825</td><td class="tg-num">–</td></tr>
            <tr><td><i>Ananas comosus</i></td><td>4615</td><td class="tg-num">26,730</td><td class="tg-num">26,730</td><td class="tg-num">55,684</td><td class="tg-num">2,611</td></tr>
            <tr><td><i>Arabidopsis halleri subsp. gemmifera</i></td><td>63677</td><td class="tg-num">33,223</td><td class="tg-num">35,223</td><td class="tg-num">34,210</td><td class="tg-num">3,089</td></tr>
            <tr><td><i>Arabidopsis lyrata subsp. lyrata</i></td><td>81972</td><td class="tg-num">33,462</td><td class="tg-num">33,462</td><td class="tg-num">65,028</td><td class="tg-num">3,576</td></tr>
            <tr><td><i>Arabidopsis thaliana</i></td><td>3702</td><td class="tg-num">32,833</td><td class="tg-num">54,013</td><td class="tg-num">102,963</td><td class="tg-num">4,071</td></tr>
            <tr><td><i>Beta vulgaris subsp. vulgaris</i></td><td>3555</td><td class="tg-num">27,964</td><td class="tg-num">30,164</td><td class="tg-num">36,808</td><td class="tg-num">2,278</td></tr>
            <tr><td><i>Brachypodium distachyon</i></td><td>15368</td><td class="tg-num">35,125</td><td class="tg-num">53,787</td><td class="tg-num">98,090</td><td class="tg-num">4,782</td></tr>
            <tr><td><i>Brassica napus</i></td><td>3708</td><td class="tg-num">104,573</td><td class="tg-num">104,573</td><td class="tg-num">254,431</td><td class="tg-num">12,028</td></tr>
            <tr><td><i>Brassica oleracea var. oleracea</i></td><td>109376</td><td class="tg-num">60,586</td><td class="tg-num">60,586</td><td class="tg-num">117,765</td><td class="tg-num">7,395</td></tr>
            <tr><td><i>Brassica rapa</i></td><td>3711</td><td class="tg-num">42,186</td><td class="tg-num">42,193</td><td class="tg-num">134,632</td><td class="tg-num">7,211</td></tr>
            <tr><td><i>Citrus x clementina</i></td><td>85681</td><td class="tg-num">27,179</td><td class="tg-num">36,736</td><td class="tg-num">66,011</td><td class="tg-num">3,353</td></tr>
            <tr><td><i>Coffea canephora</i></td><td>49390</td><td class="tg-num">25,574</td><td class="tg-num">25,574</td><td class="tg-num">51,556</td><td class="tg-num">2,569</td></tr>
            <tr><td><i>Daucus carota subsp. sativus</i></td><td>79200</td><td class="tg-num">34,263</td><td class="tg-num">34,263</td><td class="tg-num">67,746</td><td class="tg-num">3,868</td></tr>
            <tr><td><i>Digitaria exilis</i></td><td>1010633</td><td class="tg-num">59,844</td><td class="tg-num">59,985</td><td class="tg-num">120,027</td><td class="tg-num">–</td></tr>
            <tr><td><i>Glycine max</i></td><td>3847</td><td class="tg-num">57,147</td><td class="tg-num">89,662</td><td class="tg-num">176,489</td><td class="tg-num">9,954</td></tr>
            <tr><td><i>Gossypium raimondii</i></td><td>29730</td><td class="tg-num">46,830</td><td class="tg-num">68,959</td><td class="tg-num">117,217</td><td class="tg-num">–</td></tr>
            <tr><td><i>Helianthus annuus</i></td><td>4232</td><td class="tg-num">83,177</td><td class="tg-num">83,177</td><td class="tg-num">160,375</td><td class="tg-num">–</td></tr>
            <tr><td><i>Hordeum vulgare subsp. vulgare</i></td><td>112509</td><td class="tg-num">35,826</td><td class="tg-num">37,962</td><td class="tg-num">95,437</td><td class="tg-num">3,893</td></tr>
            <tr><td><i>Malus domestica</i></td><td>3750</td><td class="tg-num">42,496</td><td class="tg-num">42,496</td><td class="tg-num">85,291</td><td class="tg-num">–</td></tr>
            <tr><td><i>Manihot esculenta</i></td><td>3983</td><td class="tg-num">32,805</td><td class="tg-num">59,151</td><td class="tg-num">114,652</td><td class="tg-num">4,838</td></tr>
            <tr><td><i>Musa acuminata subsp. malaccensis</i></td><td>214687</td><td class="tg-num">35,275</td><td class="tg-num">45,855</td><td class="tg-num">86,063</td><td class="tg-num">5,849</td></tr>
            <tr><td><i>Nicotiana attenuata</i></td><td>49451</td><td class="tg-num">36,404</td><td class="tg-num">36,404</td><td class="tg-num">66,528</td><td class="tg-num">–</td></tr>
            <tr><td><i>Olea europaea subsp. europaea</i></td><td>158383</td><td class="tg-num">55,595</td><td class="tg-num">89,204</td><td class="tg-num">167,594</td><td class="tg-num">–</td></tr>
            <tr><td><i>Oryza barthii</i></td><td>65489</td><td class="tg-num">35,553</td><td class="tg-num">42,595</td><td class="tg-num">81,883</td><td class="tg-num">3,345</td></tr>
            <tr><td><i>Oryza brachyantha</i></td><td>4533</td><td class="tg-num">32,463</td><td class="tg-num">32,463</td><td class="tg-num">64,087</td><td class="tg-num">2,944</td></tr>
            <tr><td><i>Oryza glaberrima</i></td><td>4538</td><td class="tg-num">34,130</td><td class="tg-num">34,130</td><td class="tg-num">65,034</td><td class="tg-num">3,214</td></tr>
            <tr><td><i>Oryza glumipatula</i></td><td>40148</td><td class="tg-num">36,379</td><td class="tg-num">47,537</td><td class="tg-num">91,657</td><td class="tg-num">–</td></tr>
            <tr><td><i>Oryza longistaminata</i></td><td>4528</td><td class="tg-num">32,807</td><td class="tg-num">32,807</td><td class="tg-num">31,710</td><td class="tg-num">2,500</td></tr>
            <tr><td><i>Oryza meridionalis</i></td><td>40149</td><td class="tg-num">30,241</td><td class="tg-num">44,388</td><td class="tg-num">83,690</td><td class="tg-num">3,472</td></tr>
            <tr><td><i>Oryza nivara</i></td><td>4536</td><td class="tg-num">37,026</td><td class="tg-num">49,073</td><td class="tg-num">94,659</td><td class="tg-num">3,918</td></tr>
            <tr><td><i>Oryza punctata</i></td><td>4537</td><td class="tg-num">32,550</td><td class="tg-num">41,848</td><td class="tg-num">79,539</td><td class="tg-num">3,727</td></tr>
            <tr><td><i>Oryza rufipogon</i></td><td>4529</td><td class="tg-num">37,912</td><td class="tg-num">48,332</td><td class="tg-num">93,655</td><td class="tg-num">3,782</td></tr>
            <tr><td><i>Oryza sativa Indica Group</i></td><td>39946</td><td class="tg-num">42,031</td><td class="tg-num">42,031</td><td class="tg-num">80,398</td><td class="tg-num">3,838</td></tr>
            <tr><td><i>Oryza sativa Japonica Group</i></td><td>39947</td><td class="tg-num">38,993</td><td class="tg-num">45,973</td><td class="tg-num">103,782</td><td class="tg-num">4,326</td></tr>
            <tr><td><i>Phaseolus vulgaris</i></td><td>3885</td><td class="tg-num">29,324</td><td class="tg-num">33,910</td><td class="tg-num">65,843</td><td class="tg-num">4,102</td></tr>
            <tr><td><i>Prunus avium</i></td><td>42229</td><td class="tg-num">43,349</td><td class="tg-num">43,349</td><td class="tg-num">73,555</td><td class="tg-num">–</td></tr>
            <tr><td><i>Prunus dulcis</i></td><td>3755</td><td class="tg-num">34,421</td><td class="tg-num">39,011</td><td class="tg-num">77,755</td><td class="tg-num">–</td></tr>
            <tr><td><i>Prunus persica</i></td><td>3760</td><td class="tg-num">27,849</td><td class="tg-num">48,065</td><td class="tg-num">86,522</td><td class="tg-num">4,338</td></tr>
            <tr><td><i>Saccharum spontaneum</i></td><td>62335</td><td class="tg-num">83,815</td><td class="tg-num">83,815</td><td class="tg-num">53,390</td><td class="tg-num">–</td></tr>
            <tr><td><i>Setaria italica</i></td><td>4555</td><td class="tg-num">36,610</td><td class="tg-num">41,802</td><td class="tg-num">80,661</td><td class="tg-num">4,366</td></tr>
            <tr><td><i>Solanum lycopersicum</i></td><td>4081</td><td class="tg-num">33,562</td><td class="tg-num">33,562</td><td class="tg-num">70,540</td><td class="tg-num">–</td></tr>
            <tr><td><i>Solanum tuberosum</i></td><td>4113</td><td class="tg-num">40,336</td><td class="tg-num">57,525</td><td class="tg-num">149,103</td><td class="tg-num">4,197</td></tr>
            <tr><td><i>Sorghum bicolor</i></td><td>4558</td><td class="tg-num">35,567</td><td class="tg-num">48,559</td><td class="tg-num">89,299</td><td class="tg-num">4,569</td></tr>
            <tr><td><i>Theobroma cacao</i></td><td>3641</td><td class="tg-num">29,653</td><td class="tg-num">44,651</td><td class="tg-num">85,121</td><td class="tg-num">3,737</td></tr>
            <tr><td><i>Triticum aestivum</i></td><td>4565</td><td class="tg-num">120,744</td><td class="tg-num">146,597</td><td class="tg-num">270,086</td><td class="tg-num">7,268</td></tr>
            <tr><td><i>Triticum dicoccoides</i></td><td>85692</td><td class="tg-num">67,375</td><td class="tg-num">300,710</td><td class="tg-num">295,560</td><td class="tg-num">–</td></tr>
            <tr><td><i>Triticum turgidum subsp. durum</i></td><td>4567</td><td class="tg-num">66,559</td><td class="tg-num">196,153</td><td class="tg-num">384,690</td><td class="tg-num">–</td></tr>
            <tr><td><i>Triticum urartu</i></td><td>4572</td><td class="tg-num">41,492</td><td class="tg-num">61,773</td><td class="tg-num">116,098</td><td class="tg-num">2,528</td></tr>
            <tr><td><i>Vitis vinifera</i></td><td>29760</td><td class="tg-num">37,480</td><td class="tg-num">40,972</td><td class="tg-num">105,527</td><td class="tg-num">2,610</td></tr>
            <tr><td><i>Zea mays</i></td><td>4577</td><td class="tg-num">44,303</td><td class="tg-num">77,341</td><td class="tg-num">177,694</td><td class="tg-num">–</td></tr>
            <tr>
              <td><b>Total (51 species)</b></td>
              <td></td>
              <td class="tg-num"><b>2,203,336</b></td>
              <td class="tg-num"><b>3,200,127</b></td>
              <td class="tg-num"><b>5,853,814</b></td>
              <td class="tg-num"><b>157,079</b></td>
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
