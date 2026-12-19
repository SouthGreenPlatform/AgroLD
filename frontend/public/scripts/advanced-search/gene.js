var gene = {
  currentProteinPage: 0,
  currentPublicationPage: 0,
  currentOrthologyPage: 0,
  currentOrthologyRelation: "",
  currentRegulatorsPage: 0,
  currentRegulatorsDirection: "",
  hiddenGraphRelations: [],
  uri: "",
  getDescription: function (uri) {
    this.uri = uri;
    var sparql = 'PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/> \
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#> \
SELECT distinct  ?Id ?Name ?Description (?entity AS ?Uri) \
WHERE { \
  VALUES ?entity{ \
    <' + uri + '> \
  } \
OPTIONAL{?entity agrold:description ?Description}   \
OPTIONAL{?entity rdfs:label ?Name .} \
BIND(REPLACE(str(?entity), \'^.*(#|/)\', "") AS ?Id) \
}';
    var tthis = this;
    fetchDescriptionSparql(sparql, function (json) {
      WaitingModal(1);
      dispalyHeader("gene", json);
      if (typeof (json["results"]["bindings"][0]) !== 'undefined')
        ModalContext.id = json["results"]["bindings"][0]["Id"]["value"];
      else
        ModalContext.notFound();
      tthis.addEvents();
      $('#result-modal #protein').click();
    });
  },
  addEvents: function () {
    $("#protein").attr("onclick", "invoke('searchProteinsEncodedByGene'," + this.currentProteinPage + ")");
    $("#regulators").attr("onclick", "invoke('searchRegulators'," + this.currentRegulatorsPage + ")");
    $("#publication").attr("onclick", "invoke('searchPublications'," + this.currentPublicationPage + ")");
    $("#ontology").attr("onclick", "invoke('searchOntologicalTerms'," + this.currentPublicationPage + ")");
    $("#orthology").attr("onclick", "invoke('searchOrthologsAndParalogs'," + this.currentOrthologyPage + ")");
    $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    $("#expression").attr("onclick", "invoke('viewExpression')");
    $("#moreInfos").attr("onclick", "invoke('searchMoreInformations')");
  },
  searchProteinsEncodedByGene: function (page) {
    this.currentProteinPage = page;
    var type = "protein";
    displayHoldMessage("#" + type + "Result");
    var tthis = this;
    fetchApiJSON("/proteins/encoded-by-gene/?geneId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
      .then(function (rows) {
        var resultId = type + "Result";
        buildResultTable(rows, resultId);
        tthis.displayInformation(rows, page, resultId, "searchProteinsEncodedByGene");
        processHtmlResult(type);
      });
  },
  searchRegulators: function (page) {
    this.currentRegulatorsPage = page;
    var type = "gene"; // regulators/regulated genes are always Gene entities
    var resultId = "regulatorsResult";
    displayHoldMessage("#" + resultId);
    var tthis = this;
    var url = "/genes/regulators/?geneId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
    if (this.currentRegulatorsDirection) {
      url += "&direction=" + encodeURIComponent(this.currentRegulatorsDirection);
    }
    fetchApiJSON(url)
      .then(function (rows) {
        buildResultTable(rows, resultId);
        tthis.displayInformation(rows, page, resultId, "searchRegulators");
        processHtmlResult(type);
        renderRegulatorsDirectionFilter(tthis, resultId);
      });
  },
  viewExpression: function () {
    // URLs redirecting to remote web service displaying the expression of genes in charts
    var gene_name = ModalContext.uri.substring(ModalContext.uri.lastIndexOf('/') + 1);
    $("#expressionResult").html('<ul>\n\
         <li><a href="https://www.ebi.ac.uk/gxa/genes/' + gene_name + '" target="_blank">Expression Atlas</a></li>\n\
    <li><a href="http://expression.ic4r.org/global-search?gene=' + gene_name + '" target="_blank">IC4R Rice Expression Database</a></li>\n\
    <li><a href="http://ic4r.org/genes/IC4R-' + gene_name + '" target="_blank">IC4R  Information Commons for Rice</a></li>\n\
    </ul>');
  },
  searchPublications: function (page) {
    this.currentPublicationPage = page;
    var type = "publication";
    displayHoldMessage("#" + type + "Result");
    fetchApiJSON("/genes/publications/?geneId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
      .then(function (rows) {
        displayPublications(rows, type + "Result");
      });
  },
  searchOrthologsAndParalogs: function (page) {
    this.currentOrthologyPage = page;
    var type = "gene"; // orthologs/paralogs are always Gene entities
    var resultId = "orthologyResult";
    displayHoldMessage("#" + resultId);
    var tthis = this;
    var url = "/genes/orthologs-paralogs/?geneId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
    if (this.currentOrthologyRelation) {
      url += "&relation=" + encodeURIComponent(this.currentOrthologyRelation);
    }
    fetchApiJSON(url)
      .then(function (rows) {
        buildResultTable(rows, resultId);
        tthis.displayInformation(rows, page, resultId, "searchOrthologsAndParalogs");
        processHtmlResult(type);
        renderOrthologyRelationFilter(tthis, resultId);
      });
  },
  searchOntologicalTerms: function () {
    // get Gene Ontology annotations from Gramene, merged with AgroLD's own
    var type = "ontology";
    displayHoldMessage("#" + type + "Result");
    fetchApiJSON("/ontologies/terms/associated-with-gene/?geneId=" + encodeURIComponent(ModalContext.id))
      .then(function (rows) {
        if (rows.length === 0) {
          $("#ontologyResult").html('No associated Terms have been found.');
          return;
        }
        $("#ontologyResult").html('<table id="ontoResultTable"  class="display compact"></table>');
        for (var i = 0; i < rows.length; i++) {
          delete rows[i].subset; // suppression de la colonne "subset"
        }
        simpleDataDisplay(rows, "ontoResultTable");
      });
  },
  callViewAsGraph: function () {
    var tthis = this;
    viewAsGraph(this.uri, "graphViewResult", this.hiddenGraphRelations, function () {
      renderGraphRelationFilter(tthis, "graphViewResult");
    });
  },
  searchMoreInformations: function () {
    $("#moreInfosResult").html('<ul></ul>');
    fetchApiJSON("/genes/see-also/?geneUri=" + encodeURIComponent(this.uri))
      .then(function (rows) {
        for (var i = 0; i < rows.length; i++) {
          $("#moreInfosResult ul").append('<li><a href="' + rows[i].link + '" target="_blank">' + rows[i].link + '</a></li>');
        }
      });
  },
  displayInformation: function (rows, page, where, functionName) {
    var nbResults = rows.length;
    var previousBtnId = "previousPage";
    var nextBtnId = "nextPage";
    addNavButtons(nbResults, page, where, previousBtnId, nextBtnId, String(functionName));
  },
  html: '<nav id="genePage" class="nav nav-tabs flex-column flex-sm-row advs">\
                   <div id="proteinContainer">\
                       <span id="proteinPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-proteinResult" href="javascript:void(0)" id="protein"> Proteins </a></span>\
                   </div>\
                   <div id="orthologyContainer">\
                       <span id="orthologyPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-orthologyResult" href="javascript:void(0)" id="orthology"> Orthology </a></span>\
                   </div>\
                   <div id="regulatorsContainer">\
                       <span id="regulatorsPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-regulatorsResult" href="javascript:void(0)" id="regulators"> Regulators </a></span>\
                   </div>\
                   <div id="publicationContainer">\
                       <span id="publicationPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-publicationResult" href="javascript:void(0)" id="publication"> Publications </a></span>\
                   </div>\
                   <div id="ontologyContainer">\
                       <span id="ontologyPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-ontologyResult" href="javascript:void(0)" id="ontology"> Terms associated </a></span>\
                   </div>\
                   <div id="graphViewContainer">\
                       <span id="graphViewPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-graphViewResult" href="javascript:void(0)" id="graphView"> View as graph </a></span>\
                   </div>\
                   <div id="expressionContainer">\
                       <span id="expressionPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-expressionResult" href="javascript:void(0)" id="expression"> Expression </a></span>\
                   </div>\
                   <div id="moreInfosContainer">\
                       <span id="moreInfosPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-moreInfosResult" href="javascript:void(0)" id="moreInfos"> See also </a></span>\
                   </div>\
               </nav>\
               <div class="o-panel o-active" id="proteinResult"></div>\
               <div class="o-panel" id="orthologyResult"></div>\
               <div class="o-panel" id="regulatorsResult"></div>\
               <div class="o-panel" id="publicationResult"></div>\
               <div class="o-panel" id="ontologyResult"></div>\
               <div class="o-panel" id="graphViewResult"></div>\
               <div class="o-panel" id="expressionResult"></div>\
               <div class="o-panel" id="moreInfosResult"></div>'
};
