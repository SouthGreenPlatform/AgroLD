var qtl = {
    currentProteinPage: 0,
    currentOntologyPage: 0,
    html: '<nav id="qtlPage" class="nav nav-tabs flex-column flex-sm-row advs">\
                <div id="proteinContainer">\
                    <span id="proteinPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link active o-parentResult" href="javascript:void(0)" id="protein">Protein associations</a></span>\
                </div>\
                <div id="ontologyContainer">\
                    <span id="ontologyPageBtns" class="pageNavBtns"><a class="flex-sm-fill text-sm-center nav-link o-parentResult" href="javascript:void(0)" id="ontology">Ontology associations</a></span>\
                </div>\
                <div id="graphViewContainer">\
                   <span id="graphViewPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-graphViewResult" href="javascript:void(0)" id="graphView"> View as graph </a></span>\
               </div>\
            </nav>\
            <div class="o-panel o-active" id="proteinResult"></div>\
            <div class="o-panel" id="ontologyResult"></div>\
            <div class="o-panel" id="graphViewResult"></div>',

    getDescription: function (uri) {
        this.uri = uri;
        var sparql = 'PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/> \
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#> \
SELECT distinct  ?Id ?Name group_concat(distinct ?d;separator=\"; \") as ?Description (?entity AS ?Uri) \
WHERE { \
VALUES ?entity{ \
<' + uri + '> \
} \
OPTIONAL{?entity agrold:hasTrait ?d .}  \
OPTIONAL{?entity rdfs:label ?Name .} \
BIND(REPLACE(str(?entity), \'^.*(#|/)\', "") AS ?Id) \
}';

        var tthis = this;
        fetchDescriptionSparql(sparql, function (json) {
            WaitingModal(1);
            dispalyHeader("qtl", json);
            if (typeof (json["results"]["bindings"][0]) !== 'undefined')
                ModalContext.id = json["results"]["bindings"][0]["Id"]["value"];
            else
                ModalContext.notFound();
            tthis.addEvents();
            $('#result-modal #protein').click();
        });
    },
    addEvents: function () {
        $("#protein").attr("onclick", "invoke('searchProteinsAssociatedWithQtl'," + this.currentProteinPage + ")");
        $("#ontology").attr("onclick", "invoke('searchOntologyTermsAssociatedWithQtl'," + this.currentOntologyPage + ")");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
    callViewAsGraph: function () {
        mountViewAsGraphTab(this.uri, "graphViewResult");
    },
    searchProteinsAssociatedWithQtl: function (page) {
        this.currentProteinPage = page;
        var type = "protein";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/proteins/associated-with-qtl/?qtlId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchProteinsAssociatedWithQtl");
                processHtmlResult(type);
            });
    },
    searchOntologyTermsAssociatedWithQtl: function (page) {
        this.currentOntologyPage = page;
        var type = "ontology";
        displayHoldMessage("#" + type + "Result");
        var tthis = this;
        fetchApiJSON("/ontologies/terms/associated-with-qtl/?qtlId=" + encodeURIComponent(ModalContext.id) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page)
            .then(function (rows) {
                var resultId = type + "Result";
                buildResultTable(rows, resultId);
                tthis.displayInformation(rows, page, resultId, "searchOntologyTermsAssociatedWithQtl");
                processHtmlResult(type);
            });
    },
    displayInformation: function (rows, page, where, functionName) {
        var nbResults = rows.length;
        var previousBtnId = "previousPage";
        var nextBtnId = "nextPage";
        addNavButtons(nbResults, page, where, previousBtnId, nextBtnId, String(functionName));
    }
};
