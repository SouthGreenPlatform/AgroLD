var ontology = {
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
        $("#parent").attr("onclick", "invoke('searchParentById')");
        $("#children").attr("onclick", "invoke('searchChildrenById')");
        $("#protein").attr("onclick", "invoke('searchProteinIdAssociatedWithOntoId')");
        $("#qtl").attr("onclick", "invoke('searchQtlsIdAssociatedWithOntoId')");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
        callViewAsGraph: function () {
            mountViewAsGraphTab(this.uri, "graphViewResult");
        },
    searchParentById : function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued).
        var id = ModalContext.id;
        mountPaginatedResultTab("parentResult", function (page) {
            return fetchApiJSON("/ontologies/terms/parents/?id=" + encodeURIComponent(id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "ontology", DEFAULT_PAGE_SIZE);
    },
    searchChildrenById : function() {
        var id = ModalContext.id;
        mountPaginatedResultTab("childrenResult", function (page) {
            return fetchApiJSON("/ontologies/terms/children/?id=" + encodeURIComponent(id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "ontology", DEFAULT_PAGE_SIZE);
    },
    searchQtlsIdAssociatedWithOntoId : function() {
        var id = ModalContext.id;
        mountPaginatedResultTab("qtlResult", function (page) {
            return fetchApiJSON("/qtls/id-associated-with-onto-id/?ontoId=" + encodeURIComponent(id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "qtl", DEFAULT_PAGE_SIZE);
    },
    searchProteinIdAssociatedWithOntoId: function() {
        var id = ModalContext.id;
        mountPaginatedResultTab("proteinResult", function (page) {
            return fetchApiJSON("/proteins/associated-with-onto-id/?ontoId=" + encodeURIComponent(id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "protein", DEFAULT_PAGE_SIZE);
    },
};
