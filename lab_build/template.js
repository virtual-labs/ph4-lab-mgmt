// This file contains the functions to build the html page from the template and the page components
const Handlebars = require("handlebars");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");
const log = require("../logger.js");

function loadComponents(component_files) {
  const components = component_files.map((fn) =>
    fs.readFileSync(path.resolve(__dirname, "page-components", fn), "utf-8")
  );
  return components;
}

function addAnalytics(dom, analyticsSnippet) {
  dom.window.document.head.querySelector("script").innerHTML = analyticsSnippet;
  return dom;
}

function addAnalyticsBody(dom, analyticsSnippet) {
  dom.window.document.body.querySelector("noscript").innerHTML = analyticsSnippet;
  return dom;
}

function addBroadAreaName(dom, broadareaName) {
  dom.window.document.querySelector(".vlabs-page-main > div").innerHTML =
    broadareaName;
  return dom;
}

function addLabName(dom, labname) {
  dom.window.document.querySelector(".lab-name").innerHTML = labname;
  return dom;
}

function addSideBar(dom, sidebar) {
  dom.window.document.querySelector(".popupMenuItems").innerHTML = sidebar;
  dom.window.document.querySelector(".sidebar").innerHTML = sidebar;
  return dom;
}

function addContent(dom, ctnt) {
  dom.window.document.querySelector(".vlabs-page-content > div").innerHTML =
    ctnt;
  return dom;
}

function addNavbar(dom, navbar) {
  dom.window.document.querySelector("#headerNavbar").innerHTML = navbar;
  return dom;
}

// The sign-in client and its settings (auth-head.handlebars).
function addAuthHead(dom, authHead) {
  dom.window.document.head.insertAdjacentHTML("beforeend", authHead);
  return dom;
}

function populateTemplate(template, components, content) {
  log.debug("Loading Components");
  let dom = new JSDOM(`${template}`);
  let res = addAnalytics(dom, components[0]);
  res = addLabName(res, components[1]);
  res = addBroadAreaName(res, components[2]);
  res = addSideBar(res, components[3]);
  res = addNavbar(res, components[4]);
  res = addAnalyticsBody(res, components[5]);
  res = addAuthHead(res, components[6]);
  res = addContent(res, content);
  return res.serialize();
}

const RATING_DISPLAY = "https://virtual-labs.github.io/svc-rating/rating-display.js";

function buildPage(template_file, component_files, content_file, assets) {
  const main_template = Handlebars.compile(fs.readFileSync(template_file, "utf-8"))({ assets });
  const components = loadComponents(component_files);
  const contentPath = path.resolve(__dirname, "page-components", content_file);
  const dom = new JSDOM(fs.readFileSync(contentPath, "utf-8"));
  const { head } = dom.window.document;
  if (!head.querySelector(`script[src="${RATING_DISPLAY}"]`)) {
    head.insertAdjacentHTML("beforeend", `<script type="module" src="${RATING_DISPLAY}"></script>`);
  }
  return populateTemplate(main_template, components, dom.serialize());
}

function renderTemplate(fn, data) {
  log.debug(`Rendering template ${fn}`);
  const template = fs.readFileSync(fn, "utf-8");
  const base = path.parse(fn).name;

  const html = Handlebars.compile(template)(data);
  const basePath = path.resolve(__dirname, "page-components", `${base}.html`);
  fs.writeFileSync(basePath, html, "utf-8");
}

module.exports = {
  buildPage,
  renderTemplate,
};
