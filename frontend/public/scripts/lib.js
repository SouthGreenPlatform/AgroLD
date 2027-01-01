/*
 * General definitions for the advanced search
 */

var DEFAULT_PAGE_SIZE = 30; // limit number of results per page
var sparqlEndpoint = SPAR_QL_ENDPOINT_URL;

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

// buildResultTable()/processHtmlResult()/addNavButtonsADVS() (the keyword
// search results table's jQuery renderer) and displayHoldMessage()/
// removeHoldMessage()/displayResult() (the older, already-dead YASR-based
// renderer these wrapped) are gone: search.js, their only caller, is now
// KeywordSearchResults.vue + PaginatedResultTab.vue (CLAUDE.md point 15/26)
// -- the last legacy user of the "(in Sparql)" handoff this file used to
// implement. escapeHtml() stays: dispalyHeader() below still uses it.

// viewAsGraph()/renderGraphRelationFilter() (KnetmapsAdaptator-based) were
// removed here: every entity script's callViewAsGraph() now calls
// mountViewAsGraphTab() instead (CLAUDE.md point 15 step 1 -- the "View as
// graph" tab is a native Vue island, see viewAsGraphBridge.ts).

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

// processHtmlResult()/addNavButtonsADVS() (the keyword search results
// table's (in Sparql)/(display)/(Visualize)/pagination wiring) are gone:
// see the note above buildResultTable's old spot.