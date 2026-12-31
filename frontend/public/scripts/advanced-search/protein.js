var protein = {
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
        $("#gene").attr("onclick", "invoke('searchGenesEncodingProtein')");
        $("#ppi").attr("onclick", "invoke('searchPpi')");
        $("#ontology").attr("onclick", "invoke('searchOntologyTermsAssociatedWithProtein')");
        $("#orthology").attr("onclick", "invoke('searchOrthologsAndParalogs')");
        $("#publication").attr("onclick", "invoke('searchPublications')");
        $("#graphView").attr("onclick", "invoke('callViewAsGraph')");
    },
        callViewAsGraph: function () {
            mountViewAsGraphTab(this.uri, "graphViewResult");
        },
    searchGenesEncodingProtein:function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued).
        var type = "gene";
        var proteinId = ModalContext.id;
        mountPaginatedResultTab("geneResult", function (page) {
            return fetchApiJSON("/genes/encoding-protein/?proteinId=" + encodeURIComponent(proteinId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, type, DEFAULT_PAGE_SIZE);
    },
    searchPpi:function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued):
        // the min-score filter is now owned by the component itself, same
        // as its page/loading/error state.
        var type = "protein"; // interaction partners are always Protein entities
        var proteinId = ModalContext.id;
        mountPaginatedResultTab(
            "ppiResult",
            function (page, minScore) {
                var url = "/proteins/ppi/?proteinId=" + encodeURIComponent(proteinId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
                if (minScore !== "") {
                    url += "&minScore=" + encodeURIComponent(minScore);
                }
                return fetchApiJSON(url);
            },
            type,
            DEFAULT_PAGE_SIZE,
            { kind: "number", label: "Min score (/1000)", min: 0, max: 1000, step: 10 }
        );
    },
    searchOntologyTermsAssociatedWithProtein:function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued).
        var type = "ontology";
        var proteinId = ModalContext.id;
        mountPaginatedResultTab("ontologyResult", function (page) {
            return fetchApiJSON("/ontologies/terms/associated-with-protein/?proteinId=" + encodeURIComponent(proteinId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page);
        }, type, DEFAULT_PAGE_SIZE);
    },
    searchOrthologsAndParalogs:function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued):
        // the relation filter (All/Ortholog/Paralog) is now owned by the
        // component itself, same as its page/loading/error state.
        var type = "gene"; // orthologs/paralogs are always Gene entities
        var proteinId = ModalContext.id;
        mountPaginatedResultTab(
            "orthologyResult",
            function (page, relation) {
                var url = "/proteins/orthologs-paralogs/?proteinId=" + encodeURIComponent(proteinId) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page;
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
    searchPublications:function() {
        // Migrated to a native Vue island (CLAUDE.md point 15 continued):
        // this endpoint has never taken page/pageSize -- it already returns
        // every linked publication in one shot, same shape mountPublicationsTab
        // expects.
        var proteinId = ModalContext.id;
        mountPublicationsTab("publicationResult", function () {
            return fetchApiJSON("/proteins/publications/?proteinId=" + encodeURIComponent(proteinId));
        });
    }
}
