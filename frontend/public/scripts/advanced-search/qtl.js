var qtl = {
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
        $("#protein").attr("onclick", "invoke('searchProteinsAssociatedWithQtl')");
        $("#ontology").attr("onclick", "invoke('searchOntologyTermsAssociatedWithQtl')");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
    callViewAsGraph: function () {
        mountViewAsGraphTab(this.uri, "graphViewResult");
    },
    // Migrated to a native Vue island (CLAUDE.md point 20), like the other
    // unfiltered paginated tabs -- both return "No results found." for any
    // real QTL id, a pre-existing data issue, not a migration regression:
    // these DAO queries build a qtl:<gramene.qtl/{id}> IRI
    // (proteins/dao.py:get_proteins_associated_with_qtl,
    // ontologies/dao.py:get_onto_terms_associated_with_qtl), but every real
    // QTL in this app resolves under purl.agrold.org/resource/qtaro.qtl/{id}
    // instead.
    searchProteinsAssociatedWithQtl: function () {
        var qtlId = ModalContext.id;
        mountPaginatedResultTab("proteinResult", function (page) {
            return fetchApiJSON("/proteins/associated-with-qtl/?qtlId=" + encodeURIComponent(qtlId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "protein", DEFAULT_PAGE_SIZE);
    },
    searchOntologyTermsAssociatedWithQtl: function () {
        var qtlId = ModalContext.id;
        mountPaginatedResultTab("ontologyResult", function (page) {
            return fetchApiJSON("/ontologies/terms/associated-with-qtl/?qtlId=" + encodeURIComponent(qtlId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, "ontology", DEFAULT_PAGE_SIZE);
    }
};
