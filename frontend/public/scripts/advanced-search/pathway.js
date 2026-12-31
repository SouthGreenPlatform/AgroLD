var pathway = {
    html: '<nav id="pathwayPage" class="nav nav-tabs flex-column flex-sm-row advs">\
                <div id="geneContainer">\
                    <span id="genePageBtns" class="pageNavBtns">\
                        <a class="flex-sm-fill text-sm-center nav-link active o-geneResult"  href="javascript:void(0)" id="gene">Participating genes</a>\
                    </span>\
                </div>\
                <div id="graphViewContainer">\
                   <span id="graphViewPageBtns"><a class="flex-sm-fill text-sm-center nav-link o-graphViewResult" href="javascript:void(0)" id="graphView"> View as graph </a></span>\
               </div>\
            </nav>\
            <div class="o-panel o-active" id="geneResult"></div>\
            <div class="o-panel" id="graphViewResult"></div>',
    getDescription: function (uri) {
        this.uri = uri;
        var sparql = 'PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/> \
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#> \
PREFIX meaning:<http://purl.obolibrary.org/obo/IAO_0000115> \
SELECT distinct  ?Id ?Name (?entity AS ?Uri) \
WHERE { \
VALUES ?entity{ \
<' + uri + '> \
} \
OPTIONAL{?entity rdfs:label ?Name .} \
BIND(REPLACE(str(?entity), \'^.*(#|/)\', \"\") AS ?Id)\
}';
        var tthis = this;
        fetchDescriptionSparql(sparql, function (json) {
            WaitingModal(1);
            dispalyHeader("pathway", json);
            if (typeof (json["results"]["bindings"][0]) !== 'undefined')
                ModalContext.id = json["results"]["bindings"][0]["Id"]["value"];
            else
                ModalContext.notFound();
            tthis.addEvents();
            $('#result-modal #gene').click();
        });
    },
    addEvents: function () {
        $("#gene").attr("onclick", "invoke('searchParticipatingGenes')");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
    callViewAsGraph: function () {
        mountViewAsGraphTab(this.uri, "graphViewResult");
    },
    searchParticipatingGenes: function () {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued).
        var type = "gene";
        var pathwayId = ModalContext.id;
        mountPaginatedResultTab("geneResult", function (page) {
            return fetchApiJSON("/genes/participating-in-pathway/?pathwayId=" + encodeURIComponent(pathwayId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, type, DEFAULT_PAGE_SIZE);
    }
};
