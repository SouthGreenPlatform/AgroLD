/*
 * Advanced/quick search: keyword search across entity types, backed by the
 * Django REST API (agrold-django) instead of the legacy Swagger-client +
 * JAX-RS backend.
 */
var numberOfTables = 0;

var SEARCH_ENDPOINTS = {
    gene: "/genes/by-keyword/",
    protein: "/proteins/by-keyword/",
    qtl: "/qtls/by-keyword/",
    pathway: "/pathways/by-keyword/",
    ontology: "/ontologies/terms/by-keyword/"
};

function drawResultTable(rows, entityType, keyword, page) {
    buildResultTable(rows, "as-result");
    var nbResults = rows.length;
    var previousBtnId = "previousPage" + numberOfTables;
    var nextBtnId = "nextPage" + numberOfTables;
    numberOfTables++;
    addNavButtonsADVS(nbResults, page, previousBtnId, nextBtnId);
    $("#" + previousBtnId).attr("onclick", 'search("' + entityType + '","' + keyword + '",' + (page - 1) + ')');
    $("#" + nextBtnId).attr("onclick", 'search("' + entityType + '","' + keyword + '",' + (page + 1) + ')');
    processHtmlResult(entityType);
}

async function search(entityType, keyword, page) {
    var endpoint = SEARCH_ENDPOINTS[entityType];
    if (!endpoint) {
        $("#as-result").html("nothing found");
        return;
    }
    displayHoldMessage("#as-result");
    try {
        var rows = await fetchApiJSON(
            endpoint + "?keyword=" + encodeURIComponent(keyword) + "&pageSize=" + DEFAULT_PAGE_SIZE + "&page=" + page
        );
        removeHoldMessage("as-result");
        drawResultTable(rows, entityType, keyword, page);
    } catch (err) {
        removeHoldMessage("as-result");
        $("#as-result").html("<p>Error fetching results: " + err + "</p>");
    }
}
