/*
 * General definitions for the advanced search
 */

var DEFAULT_PAGE_SIZE = 30; // limit number of results per page
var sparqlEndpoint = SPAR_QL_ENDPOINT_URL;
var holdMessage = '<center id="holdMessage"><img src="images/wait_animated.gif" alt="Please Wait!"/></center>';

// Escapes HTML special characters so untrusted SPARQL/API values (titles,
// entity names, descriptions, ...) can be interpolated into an HTML string
// without being parsed as markup. Use this on every such value before it
// goes into a string passed to .html()/.append(); safe to call on
// non-strings (numbers, null/undefined).
function escapeHtml(value) {
    if (value === null || value === undefined) {
        return "";
    }
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// Matches the Django backend's default SPARQL_QUERY_TIMEOUT (seconds), used
// for the quick "description" lookups the advanced-search detail modals run
// directly against Virtuoso from the browser.
var SPARQL_DESCRIBE_TIMEOUT_MS = 20000;

// Run a quick SPARQL SELECT directly against Virtuoso (bypassing the Django
// API), used by the advanced-search entity detail modals' getDescription()
// methods. Applies both a Virtuoso-side execution timeout (the `timeout`
// query param, milliseconds — Virtuoso's own protocol extension for
// aborting query *execution* server-side) and a client-side abort, so a
// slow/hung endpoint can't leave the modal stuck on "loading" forever.
function fetchDescriptionSparql(sparql, onSuccess, onError) {
    var query = sparqlEndpoint + "?query=" + encodeURIComponent(sparql)
        + "&timeout=" + SPARQL_DESCRIBE_TIMEOUT_MS + "&format=application/json";
    $.ajax({
        url: query,
        timeout: SPARQL_DESCRIBE_TIMEOUT_MS,
        success: onSuccess,
        error: function (jqXHR, textStatus) {
            WaitingModal(1);
            console.error("SPARQL description lookup failed: " + textStatus);
            if (typeof onError === "function") onError(textStatus);
        }
    });
}

// Build a full URL to the Django REST API (WEB_APP_URL is injected by the
// Vue host page from src/assets/scripts/config.ts).
function apiUrl(path) {
    return WEB_APP_URL + "/api" + path;
}

// Fetch a Django REST endpoint returning a JSON array of flat {field: value}
// rows (the shape every /api/... endpoint returns). Replaces the old
// swagger-client-driven operation calls.
function fetchApiJSON(path) {
    return fetch(apiUrl(path), {
        // Harmless against a normal backend; required when API_BASE_URL
        // points at an ngrok tunnel (free tier), which otherwise serves an
        // HTML interstitial warning page instead of the real JSON response.
        headers: { "ngrok-skip-browser-warning": "true" }
    }).then(function (response) {
        if (!response.ok) {
            throw new Error("Request failed (" + response.status + "): " + path);
        }
        return response.json();
    });
}

// Render a flat JSON array (as returned by the Django API) as an HTML table
// compatible with processHtmlResult()'s expectations (a "URI" header column
// bearing an <a class="uri"> link). Replaces the old YASR-based
// displayResult(), which expected raw SPARQL-JSON results.
function buildResultTable(rows, targetId) {
    var container = $("#" + targetId);
    container.empty();
    if (!rows || rows.length === 0) {
        container.html("<p>No results found.</p>");
        return;
    }
    var keys = Object.keys(rows[0]);
    var table = $('<table class="resultsTable table table-striped"></table>');
    var thead = $("<thead><tr></tr></thead>");
    keys.forEach(function (key) {
        thead.find("tr").append("<th>" + escapeHtml(key) + "</th>");
    });
    table.append(thead);
    var tbody = $("<tbody></tbody>");
    rows.forEach(function (row) {
        var tr = $("<tr></tr>");
        keys.forEach(function (key) {
            var value = row[key];
            if ((key === "URI" || key === "IRI") && value) {
                tr.append('<td><a class="uri" href="' + escapeHtml(value) + '" target="_blank" rel="noopener">' + escapeHtml(value) + "</a></td>");
            } else if (key === "keyword_reference" && value) {
                // Virtuoso's bif:search_excerpt (backend/core/sparql_client.py:
                // keyword_search) wraps each matched keyword in literal
                // <b>...</b> tags. The surrounding excerpt text is still raw
                // literal data from the knowledge graph (untrusted), so it's
                // escaped like every other value below -- then, and only
                // then, these two known, fixed tag strings are turned back
                // into real markup. Any other "<" in the original text was
                // already turned into "&lt;" by escapeHtml() and won't match
                // either replace, so this can't be used to smuggle in
                // arbitrary HTML.
                tr.append("<td>" + escapeHtml(value).replace(/&lt;b&gt;/gi, "<b>").replace(/&lt;\/b&gt;/gi, "</b>") + "</td>");
            } else {
                tr.append("<td>" + escapeHtml(value !== null && value !== undefined ? value : "") + "</td>");
            }
        });
        tbody.append(tr);
    });
    table.append(tbody);
    container.append(table);
}

function viewAsGraph(entityUri, divId, excludeRelations, onRendered) {
    // visualize the description as a graph
    $("#" + divId).html("Explore AgroLD From here!");
    KNETMAPS_ADAPTATOR = new KnetmapsAdaptator(excludeRelations);
    KNETMAPS_ADAPTATOR.fetchConceptDescription(entityUri).done(function () {
       KNETMAPS_ADAPTATOR.updateNetwork("#" + divId);
       if (typeof onRendered === "function") {
           onRendered();
       }
    });
}

// Shared by gene.js and protein.js's "View as graph" tab: a checkbox per
// relation type actually present in the fetched graph (local predicate
// name -> edge count, from KnetmapsAdaptator.availableRelationCounts),
// to exclude from the graph -- it can get too dense to read otherwise
// (e.g. orthology/paralogy or regulatory edges often dominate). Toggling
// one redraws from scratch (a fresh describe4visualization fetch).
// `entity` is the gene/protein object itself (its callViewAsGraph method
// and hiddenGraphRelations state).
var GRAPH_RELATION_LABELS = {
    "SIO_000558": "Orthologs",
    "SIO_000630": "Paralogs",
    "SIO_010078": "Encodes",
    "RO_0002211": "Regulates",
    "seeAlso": "See also"
};

function renderGraphRelationFilter(entity, resultId) {
    var counts = KNETMAPS_ADAPTATOR.availableRelationCounts || {};
    var relationNames = Object.keys(counts).sort(function (a, b) {
        return counts[b] - counts[a];
    });
    if (relationNames.length === 0) {
        return;
    }
    var hidden = entity.hiddenGraphRelations || [];
    var container = $('<div style="margin-bottom: 10px;"></div>').append("<label style='margin-right: 8px;'>Show relations: </label>");
    relationNames.forEach(function (relationName) {
        var checked = hidden.indexOf(relationName) === -1;
        var id = "graphRelationFilter_" + relationName;
        var displayLabel = (GRAPH_RELATION_LABELS[relationName] || relationName) + " (" + counts[relationName] + ")";
        var label = $('<label style="margin-right: 12px; font-weight: normal;"></label>').attr("for", id);
        var checkbox = $('<input type="checkbox" style="margin-right: 4px;">').attr("id", id).prop("checked", checked);
        checkbox.on("change", function () {
            var isHidden = !$(this).prop("checked");
            var idx = entity.hiddenGraphRelations.indexOf(relationName);
            if (isHidden && idx === -1) {
                entity.hiddenGraphRelations.push(relationName);
            } else if (!isHidden && idx !== -1) {
                entity.hiddenGraphRelations.splice(idx, 1);
            }
            entity.callViewAsGraph();
        });
        label.append(checkbox).append(escapeHtml(displayLabel));
        container.append(label);
    });
    $("#" + resultId).prepend(container);
}

// Returns if a value is a string
function isString(value) {
    return typeof value === 'string' || value instanceof String;
}

function isValidURI(uriStr) {
    return isString(uriStr) && (uriStr !== "") && (uriStr.includes("/"));
}

function getPrefixedFormOfURI(uriStr) {
    var prefixedUri = uriStr;
    // if not uri, return the argument
    if (isValidURI(uriStr)) {
        // else
        var registeredPrefixes = {
            "http://www.w3.org/1999/02/22-rdf-syntax-ns": "rdf",
            "http://www.w3.org/2000/01/rdf-schema": "rdfs",
            "http://www.w3.org/2002/07/owl": "owl",
            "http://www.southgreen.fr/agrold": "agrold",
            // "http://www.southgreen.fr/agrold/vocabulary": "agrold_vocabulary",
            // "http://www.southgreen.fr/agrold/resource": "agrold_resource",
            "http://purl.org/dc/terms": "dc",
            "http://purl.obolibrary.org/obo": "obo",
            "http://purl.uniprot.org/uniprot": "uniprot",
            "http://identifiers.org/ensembl.plant": "ensembl.plant"

        };
        //console.log("getPrefixedFormOfURI uri: " + uriStr);
        var uri = new URI(uriStr);
        var dirUriStr = "";
        var localname = "";
        if (uriStr.includes("#")) { // fragment
            localname = uri.fragment().toString();
            dirUriStr = uri.fragment("").toString();
        } else { // filename
            localname = uri.filename().toString();
            dirUriStr = uri.filename("").toString();
            dirUriStr = dirUriStr.slice(0, -1);
        }
        //console.log("getPrefixedFormOfURI dirUri: " + dirUriStr);
        //console.log("getPrefixedFormOfURI localname: " + localname);
        var prefix = "";
        if (dirUriStr.includes("agrold") && !dirUriStr.endsWith("agrold")) {
            var dirUri = new URI(dirUriStr);
            prefix = "agrold:" + dirUri.filename().toString() + "/";
        } else {
            prefix = registeredPrefixes[dirUriStr];
            if (prefix !== undefined) {
                prefix += ":";
            }
        }
        prefixedUri = (prefix !== undefined ? prefix + localname : uriStr);
        //console.log("getPrefixedFormOfURI prefixedUri: " + prefixedUri);        
    }
    return String(prefixedUri);
}

function getIRIFullLocalname(iriAsString) {
    if(iriAsString === undefined){
        return iriAsString;
    }
    var uri = new URI(iriAsString);
    if (iriAsString.includes("#")) { // fragment        
        localname = uri.filename().toString() +"#"+ uri.fragment().toString();
        //console.log("localname: " + localname)
    } else { // filename
        localname = uri.filename().toString();
    }
    return localname;
}

function getIRILocalname(iriAsString) {
    if(iriAsString === undefined){
        return iriAsString;
    }
    var uri = new URI(iriAsString);
    if (iriAsString.includes("#")) { // fragment
        localname = uri.fragment().toString();
    } else { // filename
        localname = uri.filename().toString();
    }
    return localname;
}

function descriptionAsGraph(entityIRI, data, divId) {
    // each line give the value (hasValue, or isValueOf) of a relation (property) involving the entityIRI
    // Here we use Cytoscape.js to display relations in data with the entityIRI

    //document.addEventListener("DOMContentLoaded", function() {
    entityIRI = getPrefixedFormOfURI(entityIRI);
    //console.log("descriptionAsGraph entityIRI: " + entityIRI);
    // 1. build the JSON of the elements of the graph (nodes and edges)
    // color to use:    
    var centerNodeColor = 'blue'; // entityIRI node (center of the graph)
    var otherNodesColor = '#ddd'; // other nodes
    var ingoingEdgesColor = '#61bffc'; // ingoing edges
    var outgoingEdgesColor = '#ddd'; // outgoing edges
    var graphElements = {nodes: [{data: {id: entityIRI, color: centerNodeColor}}], edges: []};
    var property = "";
    var hasValue = "";
    var isValueOf = "";
    var addedNodes = [];
    var idBase = "!$#e"; // idBase to avoid confusion with some ids of nodes that has integer values
    for (i = 0; i < data.length; i++) {
        property = getPrefixedFormOfURI(data[i]["property"]);
        hasValue = getPrefixedFormOfURI(data[i]["hasValue"]);
        isValueOf = getPrefixedFormOfURI(data[i]["isValueOf"]);
        var newNodeLabel;
        var edgeSource;
        var edgeTarget;
        var edgeColor;

        if (hasValue !== "") {
            newNodeLabel = hasValue;
            edgeSource = entityIRI;
            edgeTarget = hasValue;
            edgeColor = outgoingEdgesColor;
        } else { // if (isValueOf !== "")
            newNodeLabel = isValueOf;
            edgeSource = isValueOf;
            edgeTarget = entityIRI;
            edgeColor = ingoingEdgesColor;
        }
        if (!(addedNodes.filter(value => value === newNodeLabel).length > 0)) {
            graphElements["nodes"].push({data: {id: newNodeLabel, color: otherNodesColor}});
            addedNodes.push(newNodeLabel);
        }
        graphElements["edges"].push({data: {id: idBase + i, relation: property, source: edgeSource, target: edgeTarget, color: edgeColor}});
    }
    //console.log("descriptionAsGraph: " + JSON.stringify(graphElements));
    var cy = cytoscape({
        container: document.getElementById(divId),
        elements: graphElements,
        style: [
            {
                selector: 'node',
                style: {
                    'label': 'data(id)',
                    'color': 'blue',
                    'background-color': 'data(color)',
                    'font-size': '16px',
                    'text-halign': 'center',
                    'text-valign': 'bottom',
                    'text-background-color': 'white'
                }
            }, {
                selector: 'edge',
                style: {
                    'curve-style': 'bezier',
                    'label': 'data(relation)',
                    'line-color': 'data(color)',
                    'target-arrow-color': 'data(color)',
                    'text-background-color': 'yellow',
                    'text-background-opacity': 0.4,
                    'width': '5px',
                    'target-arrow-shape': 'triangle',
                    'control-point-step-size': '140px'
                }
            },
            {
                selector: ':selected',
                style: {
                    'line-color': 'blue',
                    'target-arrow-color': 'blue',
                    'border-width': 5,
                    'border-style': 'solid',
                    'border-color': 'black'
                }
            }
        ],
        layout: {
            name: 'random',
            fit: true,
            avoidOverlap: true,
            avoidOverlapPadding: 80,
            /*position: function(ele) {
             if (ele.data('molecule') === 'DHAP') {
             return { row: ele.id() - 1, col: 1 };
             }
             return { row: ele.id(), col: 0 };
             }*/
        }
    });
}

function displayHoldMessage(target) {
    $(target).html(holdMessage);
}
function removeHoldMessage(targetId) {
    $("#" + targetId).html("");
}
function displayResult(targetId, sparqljsonResult) {
    removeHoldMessage(targetId);
    yasr = YASR(document.getElementById(targetId), {
        //this way, the URLs in the results are prettified using the defined prefixes in the query
        //getUsedPrefixes: yasqe.getPrefixesFromQuery,
        useGoogleCharts: false,
        drawOutputSelector: false,
        //drawDownloadIcon: false,
        persistency: {
            prefix: false
        }
    });

    yasr.setResponse(sparqljsonResult);
}

function displayPublications(json, targetId) {
    removeHoldMessage("publicationResult");
    if (json.length > 0) {
        $("#" + targetId).html("<ol></ol>");
        for (var i = 0; i < json.length; i++) {
            var urlv = "http://doi.org/" + json[i]["doi"];
            var authorString = json[i]["authorString"] || "";
            // Show only the first author, "et al." if there were others --
            // authorString is "Last1 FM1, Last2 FM2, ..., LastN FMN.", so a
            // comma after the first entry means there's at least a second author.
            var firstAuthor = authorString.split(",")[0].trim();
            var authors = authorString.indexOf(",") !== -1 ? firstAuthor + " et al." : firstAuthor;
            $("#" + targetId + " ol").append('<li id="paper' + i + '"><span>' + escapeHtml(authors) + ', " <b>' + escapeHtml(json[i]["title"]) + '</b> ", <i>' + escapeHtml(json[i]["journalTitle"]) + '</i>, ' + escapeHtml(json[i]["pubYear"]) + '</span></li>');
            $("#" + targetId + " ol li#paper" + i).append('<br><span>Available at: <a href="' + escapeHtml(urlv) + '" target="_blank">' + escapeHtml(urlv) + '</a></span>');
        }
    } else {
        $("#" + targetId).html("No publication found.");
    }
}

function dispalyHeader(eltType, json) {
    elt = typeof json["results"]["bindings"][0] !== 'undefined' ? json["results"]["bindings"][0] : "";
    if (elt === "") {
        return false;
    }
    var htmlTitle = $('.modal-title');
    var htmlSubTitle = $('.subtitle');
    var htmlDescription = $('.desc');
    var htmlUri = $('.uri-md');

    var name = typeof elt["Name"] !== 'undefined' ? elt["Name"]["value"] : "";
    var description = typeof elt["Description"] !== 'undefined' ? elt["Description"]["value"] : "";
    //////////////////////////////////
    htmlTitle.html('<b style="text-transform: uppercase" id="id">' + escapeHtml(eltType) + ' > ' + escapeHtml(elt["Id"]["value"]) + '</b>');
    htmlSubTitle.html('<b> ' + escapeHtml(name !== null ? name.charAt(0).toUpperCase() + name.slice(1) : '') + '</b>');
    if (description !== "") {
        htmlDescription.html('<br><big>' + escapeHtml(description) + '</big>');
    }
    graphicalInitialisation();
    var uriValue = elt["Uri"] !== undefined ? elt["Uri"]["value"] : "";
    // Only build a clickable link for http(s) URIs; otherwise just show the
    // value as text. Avoids both a broken/empty link (the previous markup
    // never closed the <a> tag or gave it any text) and a javascript:/data:
    // URI being made clickable.
    if (/^https?:\/\//i.test(uriValue)) {
        htmlUri.html('<a href="' + escapeHtml(uriValue) + '" target="_blank" rel="noopener">' + escapeHtml(uriValue) + '</a>');
    } else {
        htmlUri.text(uriValue);
    }
    return true;
}
/**
 * 
 * @param {type} data: JSON Array
 * @param {type} tableId: existing and empty table
 * @returns {undefined}
 */
function simpleDataDisplay(data, tableId) {
    //console.log("simpleDataDisplay:" + JSON.stringify(data));
    var keys = Object.keys(data[0]);
    var table = $('#' + tableId);
    $(table).append("<thead></thead>");//<></>
    var thead = $(table).children("thead").last();
    $(thead).append("<tr></tr>");
    var row = $(thead).children("tr").last();
    for (i = 0; i < keys.length; i++) {
        $(row).append("<th>" + keys[i] + "</th>");
    }
    $(table).append("<tbody></tbody>");
    var tbody = $(table).children("tbody").last();
    for (i = 0; i < data.length; i++) {
        $(tbody).append("<tr></tr>");
        var row = $(tbody).children().last();
        var elt = data[i];
        for (j = 0; j < keys.length; j++) {
            $(row).append('<td style="word-wrap:break-word;">' + escapeHtml(JSON.stringify(elt[keys[j]]).replace(/,/gi, " , ")) + "</td>");
        }
    }
    $(table).DataTable();
}

function processHtmlResult(entitiesType) {
    var tables = $("table.resultsTable");
    var table = "";
    var currentTable = "";
    for (i = 0; i < tables.length; i++) {
        if (!$(tables[i]).hasClass("complete"))
            currentTable = $(tables[i]);
    }
    if (entitiesType !== "") {
        var ths = $(currentTable).find("th");
        var uriIdx = 0;
        for (i = 0; i < ths.length; i++) {
            // buildResultTable() labels the link column "URI" or "IRI"
            // depending on the API response (e.g. pathways return "IRI",
            // see backend/pathways/dao.py); recognize both.
            if ($(ths[i]).text() === "URI" || $(ths[i]).text() === "IRI") {
                uriIdx = i;
                break;
            }
        }
        table = $(currentTable).children("tbody")[0];
        var trs = $(table).children("tr");
        for (i = 0; i < trs.length; i++) {
            var tds = $(trs[i]).children("td");
            var a = $(tds[uriIdx]).find("a.uri");
            // sparqleditor.jsp / agrold_explorer.jsp don't exist in this
            // app (nginx serves the SPA for any unknown path and the
            // router's catch-all sends it to Home), so neither link ever
            // reached its target. "(in Sparql)" now hands the query to
            // /sparql-editor through the same localStorage handoff the
            // chat page uses; "(Visualize)" now reuses the "(display)"
            // mechanism below (same .mdpre click handler, which opens the
            // modal including its own "View as graph" tab), now that the
            // modal's ModalContext/SearchContext state bridge actually
            // works.
            (function (uri) {
                var sparqlLinkBtn = $('<a href="#" style="text-decoration: none; color:#00B5AD; font-weight:bold"> (in Sparql) </a>');
                sparqlLinkBtn.on("click", function (e) {
                    e.preventDefault();
                    var sparqlQuery = 'PREFIX uri:<' + uri + '>\nSELECT ?property ?hasValue ?isValueOf\nWHERE {\n  { uri: ?property ?hasValue }\n  UNION\n  { ?isValueOf ?property uri:}\n}';
                    localStorage.setItem('sparql-query-from-chat', sparqlQuery);
                    window.location.href = '/sparql-editor';
                });
                $(a).after(sparqlLinkBtn);
            })($(a).text());
            $(a).attr("target", "_blank");
            $(tds[1]).append('<a id="' + encodeURIComponent($(a).text()) + '" name="' + entitiesType + '" class="mdpre" href="#advancedSearch.jsp?type=' + entitiesType + '&uri=' + encodeURIComponent($(a).text()) + '" style="text-decoration: none; color:#00B5AD; font-weight:bold"> (display) </a>');
            $(tds[1]).append('<a id="' + encodeURIComponent($(a).text()) + '" name="' + entitiesType + '" class="mdpre" href="#advancedSearch.jsp?type=' + entitiesType + '&uri=' + encodeURIComponent($(a).text()) + '" style="text-decoration: none; color:#00B5AD; font-weight:bold"> (Visualize) </a>');
            // Removed: a loop used to re-render any cell whose *escaped*
            // text content contained the literal substring "<b>" by
            // calling .html($(tds[j]).text()). jQuery's .text() decodes
            // HTML entities back to raw characters, so this round-trip
            // re-parsed arbitrary SPARQL/API values as HTML, undoing any
            // upstream escaping and allowing stored XSS.
        }
    }
    $(currentTable).addClass("complete");
}
//'PREFIX uri:<' + $(a).text() + '>\nSELECT ?property ?hasValue ?isValueOf\nWHERE {\n  { uri: ?property ?hasValue }\n  UNION\n  { ?isValueOf ?property uri:}\n}'

// Shared by gene.js and protein.js's Orthology tab: a relation (ortholog/
// paralog) filter dropdown, re-rendered above the result table on every
// fetch since buildResultTable() replaces the whole panel's content.
// `entity` is the gene/protein object itself (its searchOrthologsAndParalogs
// method and currentOrthologyRelation state), so this works for either caller
// without needing to know which one it is.
function renderOrthologyRelationFilter(entity, resultId) {
    var current = entity.currentOrthologyRelation || "";
    var options = [["", "All"], ["ortholog", "Ortholog"], ["paralog", "Paralog"]];
    var select = $('<select class="form-control" style="width:auto;display:inline-block;"></select>');
    options.forEach(function (opt) {
        var option = $("<option></option>").attr("value", opt[0]).text(opt[1]);
        if (opt[0] === current) {
            option.prop("selected", true);
        }
        select.append(option);
    });
    select.on("change", function () {
        entity.currentOrthologyRelation = $(this).val();
        entity.searchOrthologsAndParalogs(0);
    });
    $("#" + resultId).prepend(
        $('<div style="margin-bottom: 10px;"></div>')
            .append('<label style="margin-right: 8px;">Relation: </label>')
            .append(select)
    );
}

// gene.js's Regulators tab: a direction filter (obo:RO_0002211 "regulates"
// is directional/asymmetric, unlike Orthology's relations) -- "regulates"
// shows genes this one regulates, "regulated_by" shows genes that regulate
// this one. `entity` is the gene object (its searchRegulators method and
// currentRegulatorsDirection state).
function renderRegulatorsDirectionFilter(entity, resultId) {
    var current = entity.currentRegulatorsDirection || "";
    var options = [["", "All"], ["regulated_by", "Regulators"], ["regulates", "Regulated genes"]];
    var select = $('<select class="form-control" style="width:auto;display:inline-block;"></select>');
    options.forEach(function (opt) {
        var option = $("<option></option>").attr("value", opt[0]).text(opt[1]);
        if (opt[0] === current) {
            option.prop("selected", true);
        }
        select.append(option);
    });
    select.on("change", function () {
        entity.currentRegulatorsDirection = $(this).val();
        entity.searchRegulators(0);
    });
    $("#" + resultId).prepend(
        $('<div style="margin-bottom: 10px;"></div>')
            .append('<label style="margin-right: 8px;">Show: </label>')
            .append(select)
    );
}

// protein.js's PPI tab: a minimum-score filter on StringDB's combined
// confidence score (0-1000 -- AgroLD only imports that single combined
// score, no per-evidence-channel breakdown, see
// proteins.dao.get_protein_protein_interactions). `entity` is the protein
// object (its searchPpi method and currentPpiMinScore state).
function renderPpiMinScoreFilter(entity, resultId) {
    var input = $('<input type="number" class="form-control" min="0" max="1000" step="10" style="width:100px;display:inline-block;">')
        .val(entity.currentPpiMinScore);
    input.on("change", function () {
        // Kept as a string, not parseInt()'d: AdvancedSearchModal.vue's
        // onModalHidden() resets every *numeric* property of the active
        // entity object to 0 when the modal closes (meant for the
        // currentXPage counters) -- the same reason
        // currentOrthologyRelation/currentRegulatorsDirection are strings.
        // A number here would silently reset to 0 (not "no filter", an
        // actual "only interactions scoring 0 or more") on next open.
        entity.currentPpiMinScore = $(this).val();
        entity.searchPpi(0);
    });
    $("#" + resultId).prepend(
        $('<div style="margin-bottom: 10px;"></div>')
            .append('<label style="margin-right: 8px;">Min score (/1000): </label>')
            .append(input)
    );
}
/**
 * Gestion de la pagination au niveau de l'outil de recherche.
 * @param {type} nbResults
 * @param {type} currentPageo
 * @param {type} previousBtnId
 * @param {type} nextBtnId
 * @returns {undefined}
 */
function addNavButtonsADVS(nbResults, currentPageo, previousBtnId, nextBtnId, targetId) {
    var nav = "";
    if (currentPageo > 0) {
        nav = '<button class="btn btn-secondary o-secondary" id="' + previousBtnId + '"><i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page</button>';
    }
    if (DEFAULT_PAGE_SIZE === nbResults) {
        nav += ('<button class="btn btn-secondary o-secondary" id="' + nextBtnId + '" style="position: relative;right: 0px;">Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i></button>');
    }
    // ".yasr_header" was the old YASR widget's header; buildResultTable()'s
    // flat-table renderer has no such element, so the previous/next
    // buttons were silently dropped. Prepend them into the actual result
    // container instead.
    $("#" + targetId).prepend(nav);
}
/**
 * Gestion de la génération des boutons de pagination à l'intérieur du modal.
 * @param {type} nbResults
 * @param {type} currentPageo
 * @param {type} divIdo
 * @param {type} previousBtnId
 * @param {type} nextBtnId
 * @param {type} functionName
 * @returns {undefined}
 */
function addNavButtons(nbResults, currentPageo, divIdo, previousBtnId, nextBtnId, functionName) {
    var pager = $("#result-modal #" + divIdo);
    if (currentPageo > 0) {
        pager.prepend('<button class="btn btn-secondary o-secondary" onclick="invoke(\'' + functionName + '\',' + (currentPageo - 1) + ')" id="' + previousBtnId + '-top"><i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page</button>');
        pager.append('<button class="btn btn-secondary o-secondary" onclick="invoke(\'' + functionName + '\',' + (currentPageo - 1) + ')" id="' + previousBtnId + '-top' + '"><i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page</button>');
    }
    if (DEFAULT_PAGE_SIZE === nbResults) {
        pager.prepend('<button class="btn btn-secondary o-secondary" onclick="invoke(\'' + functionName + '\',' + (currentPageo + 1) + ')" id="' + nextBtnId + '-bottom' + '" style="position: relative;right: 0px;">Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i></button>');
        pager.append('<button class="btn btn-secondary o-secondary" onclick="invoke(\'' + functionName + '\',' + (currentPageo + 1) + ')" id="' + nextBtnId + '-bottom' + '" style="position: relative;right: 0px;">Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i></button>');
    }
}