var protein = {
    currentGenePage : 0,
    currentOntologyPage : 0,
    currentOrthologyPage : 0,
    currentOrthologyRelation : "",
    currentPpiPage : 0,
    currentPpiMinScore : "",
    hiddenGraphRelations : [],
    html:'<nav id="proteinPage" class="nav nav-tabs flex-column flex-sm-row advs">\
                <div id="geneContainer">\
                    <span id="genePageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-geneResult" href="javascript:void(0)" id="gene"> is encoded by </a></span>\
                </div>\
                <div id="orthologyContainer">\
                    <span id="orthologyPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-orthologyResult" href="javascript:void(0)" id="orthology"> Orthology </a></span>\
                </div>\
                <div id="ppiContainer">\
                    <span id="ppiPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-ppiResult" href="javascript:void(0)" id="ppi"> PPI</a></span>\
                </div>\
                <div id="ontologyContainer">\
                    <span id="ontologyPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-ontologyResult" href="javascript:void(0)" id="ontology"> Ontology </a></span>\
                </div>\
                <div id="graphViewContainer">\
                       <span id="graphViewPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-graphViewResult" href="javascript:void(0)" id="graphView"> View as graph </a></span>\
                   </div>\
                <div id="publicationContainer">\
                    <span id="publicationPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-publicationResult" href="javascript:void(0)" id="publication"> Publications </a></span>\
                </div>\
            </nav>\
        <div id="geneResult" class="o-panel o-active"></div>\
        <div id="orthologyResult" class="o-panel"></div>\
        <div id="ppiResult" class="o-panel"></div>\
        <div id="ontologyResult" class="o-panel"></div>\
        <div class="o-panel" id="graphViewResult"></div>\
        <div id="publicationResult" class="o-panel"></div>',
uri: "",
        getDescription: function(uri){
            this.uri = uri;
            // ?Description used to be required (no OPTIONAL), unlike every
            // other entity type's getDescription() (gene.js, qtl.js,
            // pathway.js, ontology.js all wrap their equivalent clause in
            // OPTIONAL or a UNION-with-empty-default). Since many real
            // proteins have no agrold:description triple, that made the
            // whole row -- including ?Id, which only needs string-parsing
            // the URI and doesn't actually depend on a description existing
            // -- vanish for them. The modal's success handler then hit its
            // "not found" branch, which called ModalContext.notFound() (not
            // a real function anywhere in this app) and threw, aborting
            // before the tab click handlers were ever wired up: every
            // "(display)" tab stayed blank for any such protein.
            var sparql = 'PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/> \
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#> \
SELECT distinct  ?Id ?Name ?Description (?entity AS ?Uri) \
WHERE { \
  VALUES ?entity{ \
    <' + uri + '> \
  } \
OPTIONAL{?entity agrold:description ?Description .} \
OPTIONAL{?entity rdfs:label ?Name .} \
BIND(REPLACE(str(?entity), \'^.*(#|/)\', \"\") AS ?Id) \
}';

        var tthis= this;
        fetchDescriptionSparql(sparql, function (json) {
            WaitingModal(1);
            dispalyHeader("protein", json);
            if(typeof (json["results"]["bindings"][0]) !== 'undefined')
                ModalContext.id = json["results"]["bindings"][0]["Id"]["value"];
            else
                ModalContext.notFound();
            tthis.addEvents();
            $('#result-modal #gene').click();
        });
    },
    addEvents :function() {
        $("#gene").attr("onclick", "invoke('searchGenesEncodingProtein'," + this.currentGenePage + ")");
        $("#ppi").attr("onclick", "invoke('searchPpi'," + this.currentPpiPage + ")");
        $("#ontology").attr("onclick", "invoke('searchOntologyTermsAssociatedWithProtein'," + this.currentOntologyPage + ")");
        $("#orthology").attr("onclick", "invoke('searchOrthologsAndParalogs'," + this.currentOrthologyPage + ")");
        $("#publication").attr("onclick", "invoke('searchPublications')");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
        callViewAsGraph: function () {
            var tthis = this;
            viewAsGraph(this.uri, "graphViewResult", this.hiddenGraphRelations, function () {
                renderGraphRelationFilter(tthis, "graphViewResult");
            });
        },
    searchGenesEncodingProtein:function(page) {
        this.currentGenePage = page;
        var type = "gene";
        displayHoldMessage("#" + type + "Result");
        var tthis=this;
        fetchApiJSON("/genes/encoding-protein/?proteinId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchGenesEncodingProtein");
                processHtmlResult(type);
            });
    },
    searchPpi:function(page) {
        this.currentPpiPage = page;
        var type = "protein"; // interaction partners are always Protein entities
        var resultId = "ppiResult";
        displayHoldMessage("#" + resultId);
        var tthis=this;
        var url = "/proteins/ppi/?proteinId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
        if (this.currentPpiMinScore !== "") {
            url += "&minScore=" + encodeURIComponent(this.currentPpiMinScore);
        }
        fetchApiJSON(url)
            .then(function (rows) {
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchPpi");
                processHtmlResult(type);
                renderPpiMinScoreFilter(tthis, resultId);
            });
    },
    searchOntologyTermsAssociatedWithProtein:function(page) {
        this.currentOntologyPage = page;
        var type = "ontology";
        displayHoldMessage("#" + type + "Result");
        var tthis=this;
        fetchApiJSON("/ontologies/terms/associated-with-protein/?proteinId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchOntologyTermsAssociatedWithProtein");
                processHtmlResult(type);
            });
    },
    searchOrthologsAndParalogs:function(page) {
        this.currentOrthologyPage = page;
        var type = "gene"; // orthologs/paralogs are always Gene entities
        var resultId = "orthologyResult";
        displayHoldMessage("#" + resultId);
        var tthis=this;
        var url = "/proteins/orthologs-paralogs/?proteinId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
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
    searchPublications:function() {
        displayHoldMessage("#publicationResult");
        fetchApiJSON("/proteins/publications/?proteinId=" + encodeURIComponent(ModalContext.id))
            .then(function (json) {
                displayPublications(json, "publicationResult");
            });
    },
    displayInformation: function(rows, page, where, functionName) {
        var nbResults = rows.length;
        var previousBtnId = "previousPage";
        var nextBtnId = "nextPage";
        addNavButtons(nbResults, page, where, previousBtnId, nextBtnId, String(functionName));
    }
}
