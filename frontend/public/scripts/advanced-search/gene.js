var gene = {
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
    $("#protein").attr("onclick", "invoke('searchProteinsEncodedByGene')");
    $("#regulators").attr("onclick", "invoke('searchRegulators')");
    $("#publication").attr("onclick", "invoke('searchPublications')");
    $("#ontology").attr("onclick", "invoke('searchOntologicalTerms')");
    $("#orthology").attr("onclick", "invoke('searchOrthologsAndParalogs')");
    $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    $("#expression").attr("onclick", "invoke('viewExpression')");
    $("#moreInfos").attr("onclick", "invoke('searchMoreInformations')");
  },
  searchProteinsEncodedByGene: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): the
    // component owns its own page/loading/error state, so no more
    // buildResultTable()/processHtmlResult()/addNavButtons() here.
    var type = "protein";
    var geneId = ModalContext.id;
    mountPaginatedResultTab("proteinResult", function (page) {
      return fetchApiJSON("/proteins/encoded-by-gene/?geneId=" + encodeURIComponent(geneId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
    }, type, DEFAULT_PAGE_SIZE);
  },
  searchRegulators: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): the
    // direction filter (All/Regulators/Regulated genes) is now owned by
    // the component itself, same as its page/loading/error state.
    var type = "gene"; // regulators/regulated genes are always Gene entities
    var geneId = ModalContext.id;
    mountPaginatedResultTab(
      "regulatorsResult",
      function (page, direction) {
        var url = "/genes/regulators/?geneId=" + encodeURIComponent(geneId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
        if (direction) {
          url += "&direction=" + encodeURIComponent(direction);
        }
        return fetchApiJSON(url);
      },
      type,
      DEFAULT_PAGE_SIZE,
      {
        kind: "select",
        label: "Show",
        options: [
          { value: "", label: "All" },
          { value: "regulated_by", label: "Regulators" },
          { value: "regulates", label: "Regulated genes" }
        ]
      }
    );
  },
  viewExpression: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): same
    // 3 static links as before, now Vue-bound (:href) instead of built by
    // jQuery .html() string concatenation.
    var gene_name = ModalContext.uri.substring(ModalContext.uri.lastIndexOf('/') + 1);
    mountExpressionTab("expressionResult", gene_name);
  },
  searchPublications: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): a
    // single pageSize=500 request (the backend's MAX_PAGE_SIZE) returns the
    // complete list in one shot. No real gene currently has more than 500
    // linked publications, and the underlying SPARQL query has no stable
    // ORDER BY, so true pagination (LIMIT/OFFSET page by page) isn't safe
    // here anyway -- see CLAUDE.md for details.
    var geneId = ModalContext.id;
    mountPublicationsTab("publicationResult", function () {
      return fetchApiJSON("/genes/publications/?geneId=" + encodeURIComponent(geneId) + "&pageSize=500&page=0");
    });
  },
  searchOrthologsAndParalogs: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): the
    // relation filter (All/Ortholog/Paralog) is now owned by the component
    // itself, same as its page/loading/error state.
    var type = "gene"; // orthologs/paralogs are always Gene entities
    var geneId = ModalContext.id;
    mountPaginatedResultTab(
      "orthologyResult",
      function (page, relation) {
        var url = "/genes/orthologs-paralogs/?geneId=" + encodeURIComponent(geneId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
        if (relation) {
          url += "&relation=" + encodeURIComponent(relation);
        }
        return fetchApiJSON(url);
      },
      type,
      DEFAULT_PAGE_SIZE,
      {
        kind: "select",
        label: "Relation",
        options: [
          { value: "", label: "All" },
          { value: "ortholog", label: "Ortholog" },
          { value: "paralog", label: "Paralog" }
        ]
      }
    );
  },
  searchOntologicalTerms: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): the
    // component owns its own loading/error/search/sort state, and drops
    // the "subset" column itself (no more delete rows[i].subset here).
    var geneId = ModalContext.id;
    mountTermsAssociatedTab("ontologyResult", function () {
      return fetchApiJSON("/ontologies/terms/associated-with-gene/?geneId=" + encodeURIComponent(geneId));
    });
  },
  callViewAsGraph: function () {
    mountViewAsGraphTab(this.uri, "graphViewResult");
  },
  searchMoreInformations: function () {
    // Migrated to a native Vue island (CLAUDE.md point 15 continued): real
    // pagination, unlike the legacy version which always fetched page 0
    // with the backend's default pageSize and silently dropped the rest
    // (some genes carry several thousand distinct see-also links). Vue's
    // :href/text binding also removes the unescaped-string-concatenation
    // pattern the old jQuery .append() call had.
    var geneUri = this.uri;
    mountSeeAlsoTab("moreInfosResult", function (page) {
      return fetchApiJSON("/genes/see-also/?geneUri=" + encodeURIComponent(geneUri) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
    }, DEFAULT_PAGE_SIZE);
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
