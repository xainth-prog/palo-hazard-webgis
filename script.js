"use strict";

const paloCenter = [11.166, 124.983];
const townHallLat = 11.16012;
const townHallLon = 124.99013;
const get = (id) => document.getElementById(id);
const locateButton = get("btn-locate");
const statusBanner = get("nearest-banner");
const search = get("search-input");
const typeFilters = get("type-filters");
const riskFilters = get("risk-filters");
const directory = get("location-list");

function showStatus(message, error = false) {
  statusBanner.hidden = !message;
  statusBanner.textContent = message;
  statusBanner.classList.toggle("error", error);
}

if (typeof L === "undefined") {
  get("map").textContent = "Leaflet could not load. Check your connection and reload.";
  get("map").classList.add("map-status");
} else {
  initializeMap();
}

function initializeMap() {
  const map = L.map("map").setView(paloCenter, 12);
  const street = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const imagery = L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics, and GIS contributors" }
  );
  L.control.layers({ "Street map": street, "Satellite imagery": imagery }).addTo(map);
  L.control.scale({ imperial: false }).addTo(map);

  const hall = L.marker([townHallLat, townHallLon], {
    title: "Palo Municipal Hall",
    alt: "Palo Municipal Hall",
    icon: L.divIcon({ className: "hall-icon", html: "H", iconSize: [24, 24], iconAnchor: [12, 12] }),
  }).addTo(map).bindPopup(
    '<div class="popup-card"><h3>Palo Municipal Hall</h3><p>Municipal reference point</p>' +
    '<p>11.16012° N, 124.99013° E</p><a href="https://mapcarta.com/W104951146">Location source</a></div>'
  );

  map.on("mousemove", ({ latlng }) => {
    get("cursor-coords").textContent = `WGS 84 · ${latlng.lat.toFixed(5)}° N, ${latlng.lng.toFixed(5)}° E`;
  });

  // Hazard polygons, shelter markers and temporary location results use separate layers.
  const visible = L.layerGroup().addTo(map);
  const locationResult = L.layerGroup().addTo(map);
  const records = [];
  let fullExtent = null;
  let requestId = 0;
  let loadState = "loading";

  const isShelter = (props) => props.feature_type === "Evacuation Center";

  function colorFor(props) {
    if (isShelter(props)) return "#2563eb";
    switch (props.risk_level) {
      case "High": return "#dc2626";
      case "Moderate": return "#f59e0b";
      case "Low": return "#16a34a";
      default: return "#64748b";
    }
  }

  function popupFor(props) {
    const root = document.createElement("div");
    root.className = "popup-card";
    const title = document.createElement("h3");
    title.textContent = props.name || "Unnamed location";
    root.append(title);

    const coordinates = `${props.latitude.toFixed(5)}° N, ${props.longitude.toFixed(5)}° E`;
    const position = isShelter(props) ? coordinates : `${coordinates} (polygon centroid)`;
    const details = [
      ["Feature type", props.feature_type],
      ["Risk level", isShelter(props) ? "Evacuation site (historical)" : props.risk_level],
      ["Coordinates", position],
      ["Remarks", props.capacity_or_notes],
    ];
    for (const [label, value] of details) {
      const line = document.createElement("p");
      const key = document.createElement("strong");
      key.textContent = `${label}: `;
      line.append(key, value || "Unavailable");
      root.append(line);
    }
    for (const [label, url] of [
      ["Data source", props.source_url],
      ["Location source", props.coordinate_source_url],
    ]) {
      if (!url) continue;
      const link = document.createElement("a");
      link.textContent = label;
      link.href = url;
      const line = document.createElement("p");
      line.append(link);
      root.append(line);
    }
    return root;
  }

  function showFeature(record) {
    if (record.layer.getBounds) {
      map.fitBounds(record.layer.getBounds(), { padding: [32, 32], maxZoom: 15 });
    } else {
      map.setView(record.position, 15);
    }
    record.layer.openPopup();
  }

  function selectedValue(group, key) {
    return group.querySelector(".active").dataset[key];
  }

  function selectChip(group, selected) {
    for (const button of group.querySelectorAll("button")) {
      button.classList.toggle("active", button === selected);
      button.setAttribute("aria-pressed", String(button === selected));
    }
  }

  function clearLocation() {
    requestId += 1;
    locationResult.clearLayers();
    showStatus("");
  }

  function applyFilters() {
    const type = selectedValue(typeFilters, "type");
    const risk = selectedValue(riskFilters, "risk");
    const term = search.value.trim().toLowerCase();
    const matching = records.filter(({ props }) =>
      (type === "all" || props.feature_type === type) &&
      (risk === "all" || props.risk_level === risk) &&
      `${props.name} ${props.feature_type} ${isShelter(props) ? "shelter" : props.risk_level}`
        .toLowerCase().includes(term)
    );

    visible.clearLayers();
    directory.replaceChildren();
    get("visible-count").textContent = matching.length;
    for (const record of matching) {
      visible.addLayer(record.layer);
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "location-item";

      const swatch = document.createElement("span");
      swatch.className = `swatch ${record.props.risk_level.toLowerCase()}`;
      swatch.setAttribute("aria-hidden", "true");

      const meta = document.createElement("span");
      meta.className = "location-meta";
      const name = document.createElement("span");
      name.className = "location-name";
      name.textContent = record.props.name;
      const type = document.createElement("span");
      type.className = "location-sub";
      type.textContent = isShelter(record.props)
        ? "Evacuation site · past use"
        : `${record.props.feature_type} · ${record.props.risk_level}`;
      meta.append(name, type);
      button.append(swatch, meta);
      button.addEventListener("click", () => showFeature(record));
      item.append(button);
      directory.append(item);
    }
    if (!matching.length) {
      const item = document.createElement("li");
      item.className = "empty-state";
      item.textContent = {
        loading: "Loading map features…",
        error: "The map data could not be loaded. Reload to retry.",
        ready: "No matching locations.",
      }[loadState];
      directory.append(item);
    }
  }

  for (const group of [typeFilters, riskFilters]) {
    selectChip(group, group.querySelector(".active"));
    group.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      clearLocation();
      selectChip(group, button);
      applyFilters();
    });
  }

  search.addEventListener("input", () => {
    clearLocation();
    applyFilters();
  });

  get("btn-reset").addEventListener("click", () => {
    clearLocation();
    search.value = "";
    selectChip(typeFilters, typeFilters.querySelector('[data-type="all"]'));
    selectChip(riskFilters, riskFilters.querySelector('[data-risk="all"]'));
    applyFilters();
    map.closePopup();
    if (fullExtent) map.fitBounds(fullExtent, { padding: [28, 28], maxZoom: 13 });
    else map.setView(paloCenter, 12);
  });

  locateButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      showStatus("This browser does not support location access.", true);
      return;
    }
    clearLocation();
    const currentRequest = requestId;
    showStatus("Requesting your location…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (currentRequest !== requestId) return;
      const origin = L.latLng(coords.latitude, coords.longitude);
      const closest = records.filter(({ props }) => isShelter(props))
        .map((record) => ({ record, distance: origin.distanceTo(record.position) }))
        .sort((a, b) => a.distance - b.distance)[0];
      if (!closest) {
        showStatus("No evacuation sites are in the dataset.", true);
        return;
      }

      if (!visible.hasLayer(closest.record.layer)) {
        locationResult.addLayer(L.circleMarker(closest.record.position, shelterStyle(closest.record.props))
          .bindPopup(popupFor(closest.record.props)));
      }
      L.circleMarker(origin, { radius: 7, color: "#fff", fillColor: "#111827", fillOpacity: 1 })
        .bindTooltip("Your location").addTo(locationResult);
      L.polyline([origin, closest.record.position], {
        color: "#2563eb", weight: 2, dashArray: "6 6", interactive: false,
      }).addTo(locationResult);
      map.fitBounds(L.latLngBounds(origin, closest.record.position), { padding: [32, 32], maxZoom: 15 });
      const distance = closest.distance < 1000
        ? `${Math.round(closest.distance)} m`
        : `${(closest.distance / 1000).toFixed(2)} km`;
      showStatus(`Nearest mapped site: ${closest.record.props.name} · ${distance} straight-line. Confirm activation with Palo MDRRMO.`);
      statusBanner.scrollIntoView({ block: "nearest" });
    }, () => {
      if (currentRequest === requestId) {
        showStatus("Location unavailable. Check your browser permissions or use the map directory.", true);
      }
    }, { timeout: 10000 });
  });

  function shelterStyle(props) {
    return { radius: 8, color: "#fff", weight: 2, fillColor: colorFor(props), fillOpacity: 1 };
  }

  // Nearest evacuation site for each barangay (straight line from polygon centroid).
  const getJson = (url) => fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Request failed (${r.status})`);
    return r.json();
  });
  Promise.all([getJson("./data/barangays.geojson"), getJson("./data/hazard.geojson")])
    .then(([barangays, hazards]) => {
      const shelters = hazards.features.map((f) => f.properties).filter(isShelter);
      const rows = barangays.features.map((feature) => {
        const { name, lat, lon } = feature.properties;
        const origin = L.latLng(lat, lon);
        const nearest = shelters
          .map((s) => ({ s, target: L.latLng(s.latitude, s.longitude) }))
          .map((c) => ({ ...c, metres: origin.distanceTo(c.target) }))
          .sort((a, b) => a.metres - b.metres)[0];
        return { feature, name, origin, ...nearest };
      }).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

      const list = get("barangay-list");
      list.replaceChildren();
      for (const row of rows) {
        const text = `${(row.metres / 1000).toFixed(2)} km to ${row.s.name}`;
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "location-item";
        const meta = document.createElement("span");
        meta.className = "location-meta";
        for (const [cls, value] of [["location-name", row.name], ["location-sub", text]]) {
          const span = document.createElement("span");
          span.className = cls;
          span.textContent = value;
          meta.append(span);
        }
        button.append(meta);
        button.addEventListener("click", () => {
          clearLocation();
          const outline = L.geoJSON(row.feature, {
            style: { color: "#7c3aed", weight: 2, fillOpacity: 0.08 }, interactive: false,
          }).addTo(locationResult);
          L.polyline([row.origin, row.target], { color: "#7c3aed", dashArray: "6 6" }).addTo(locationResult);
          L.circleMarker(row.target, shelterStyle(row.s)).bindTooltip(row.s.name).addTo(locationResult);
          L.circleMarker(row.origin, { radius: 6, color: "#7c3aed" }).addTo(locationResult);
          map.fitBounds(outline.getBounds().extend(row.target), { padding: [32, 32] });
          showStatus(`${row.name}: ${text} (straight-line).`);
        });
        item.append(button);
        list.append(item);
      }
    })
    .catch(() => { get("barangay-list").textContent = "Barangay data could not be loaded."; });

  // Read the external dataset using a project-relative URL for GitHub Pages.
  applyFilters();
  fetch("./data/hazard.geojson")
    .then((response) => {
      if (!response.ok) throw new Error(`GeoJSON request failed (${response.status})`);
      return response.json();
    })
    .then((data) => {
      const collection = L.geoJSON(data, {
        style: ({ properties }) => isShelter(properties) ? shelterStyle(properties) : ({
          color: colorFor(properties),
          weight: 1.25,
          opacity: 0.8,
          fillOpacity: 0.19,
          smoothFactor: 0.35,
          dashArray: properties.feature_type === "Landslide" ? "5 4" : null,
        }),
        pointToLayer: (feature, position) => L.circleMarker(position, shelterStyle(feature.properties)),
        onEachFeature: (feature, layer) => {
          const props = feature.properties;
          layer.bindPopup(popupFor(props));
          records.push({ props, layer, position: L.latLng(props.latitude, props.longitude) });
        },
      });
      fullExtent = collection.getBounds().extend(hall.getLatLng());
      map.fitBounds(fullExtent, { padding: [28, 28], maxZoom: 13 });
      get("stat-total").textContent = records.length;
      get("stat-high").textContent = records.filter(({ props }) => props.risk_level === "High").length;
      get("stat-mod").textContent = records.filter(({ props }) => props.risk_level === "Moderate").length;
      get("stat-safe").textContent = records.filter(({ props }) => isShelter(props)).length;
      locateButton.disabled = !records.some(({ props }) => isShelter(props));
      loadState = "ready";
      applyFilters();
    })
    .catch((error) => {
      loadState = "error";
      applyFilters();
      showStatus(error.message, true);
    });
}
