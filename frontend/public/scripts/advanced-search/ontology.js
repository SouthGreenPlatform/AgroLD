var ontology = {
    currentParentPage : 0,
    currentChildrenPage : 0,
    currentProteinPage : 0,
    currentQtlPage : 0,
    id:'',
    html:'<nav id="ontologyPage" class="nav nav-tabs flex-column flex-sm-row advs">\
            <div id="parentContainer">\
                <span id="parentPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-parentResult" href="javascript:void(0)" id="parent"> Parents </a></span>\
            </div>\
            <div id="childrenContainer">\
                <span id="childrenPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-childrenResult" href="javascript:void(0)" id="children"> Children </a></span>\
            </div>\
            <div id="proteinContainer">\
                <span id="proteinPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-proteinResult" href="javascript:void(0)" id="protein"> Proteins associated </a></span>\
            </div>\
            <div id="qtlContainer">\
                <span id="qtlPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-qtlResult" href="javascript:void(0)" id="qtl"> QTL associated </a></span>\
            </div>\
                    <div id="graphViewContainer">\
                       <span id="graphViewPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-graphViewResult" href="javascript:void(0)" id="graphView"> View as graph </a></span>\
                   </div>\
        </nav>\
        <div class="o-panel o-active" id="parentResult"><div id="zbtn"></div></div>\
        <div class="o-panel" id="childrenResult"></div>\
        <div class="o-panel" id="proteinResult"></div>\
        <div class="o-panel" id="qtlResult"></div>\
<div class="o-panel" id="graphViewResult"></div>',
    getDescription : function(uri) {
        this.uri = uri;
        var sparql = 'PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/> \
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#> \
PREFIX meaning:<http://purl.obolibrary.org/obo/IAO_0000115> \
SELECT distinct  ?Id ?Name ?Description (?entity AS ?Uri) \
WHERE { \
  VALUES ?entity{ \
    <' + uri + '> \
  } \
{?entity meaning: ?Description}UNION{BIND("" as ?Description)} .  \
{?entity rdfs:label ?Name}UNION{BIND("" as ?Name)} \
BIND(REPLACE(str(?entity), \'^.*(#|/)\', \"\") AS ?localname)\
BIND(REPLACE(?localname, \"_\", \":\") as ?Id).}';
        var tthis = this;
        fetchDescriptionSparql(sparql, function (json) {
            WaitingModal(1);
            dispalyHeader("ontology", json);
            if(typeof (json["results"]["bindings"][0]) !== 'undefined')
                ModalContext.id = json["results"]["bindings"][0]["Id"]["value"];
            else
                ModalContext.notFound();
            tthis.addEvents();
            $('#parent').click();
        });
    },
    addEvents : function() {
        $("#parent").attr("onclick", "invoke('searchParentById'," + this.currentParentPage + ")");
        $("#children").attr("onclick", "invoke('searchChildrenById'," + this.currentChildrenPage+ ")");
        $("#protein").attr("onclick", "invoke('searchProteinIdAssociatedWithOntoId'," + this.currentProteinPage+ ")");
        $("#qtl").attr("onclick", "invoke('searchQtlsIdAssociatedWithOntoId'," + this.currentQtlPage+ ")");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
        callViewAsGraph: function () {
            mountViewAsGraphTab(this.uri, "graphViewResult");
        },
    searchParentById : function(page) {
        this.currentParentPage = page;
        var type = "parent";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/ontologies/terms/parents/?id=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchParentById");
                processHtmlResult("ontology");
            });
    },
    searchChildrenById : function(page) {
        this.currentChildrenPage = page;
        var type = "children";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/ontologies/terms/children/?id=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchChildrenById");
                processHtmlResult("ontology");
            });
    },
    searchQtlsIdAssociatedWithOntoId : function(page) {
        this.currentQtlPage = page;
        var type = "qtl";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/qtls/id-associated-with-onto-id/?ontoId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchQtlsIdAssociatedWithOntoId");
                processHtmlResult(type);
            });
    },
    searchProteinIdAssociatedWithOntoId: function(page) {
        this.currentProteinPage = page;
        var type = "protein";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/proteins/associated-with-onto-id/?ontoId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchProteinIdAssociatedWithOntoId");
                processHtmlResult(type);
            });
    },
    displayInformation: function(rows, page, where, functionName) {
        var nbResults = rows.length;
        var previousBtnId = "previousPage";
        var nextBtnId = "nextPage";
        addNavButtons(nbResults, page, where, previousBtnId, nextBtnId, String(functionName));
    },
};
