import React, { useState, useMemo, useEffect, useRef, useId } from "react";
import {
  ClipboardList, CalendarDays, Boxes, Truck, Calendar, Plus, Archive,
  Search, ScanLine, ChevronDown, ChevronRight, X, FileText, QrCode,
  Shield, Check, Pencil, MapPin, Upload, CircleUser, Menu,
  ArrowRight, Package, Users, Warehouse, Filter, RotateCcw, Building2,
  Eye, ChevronLeft, KeyRound, Smartphone, Unlock, LogOut, Link2, LayoutGrid, List as ListIcon, Wrench, AlertTriangle, BarChart3, CreditCard, Trash2,
  Mail, Inbox, Send, Phone, UserPlus,
} from "lucide-react";
import * as db from "./db.js";

/* ------------------------------------------------------------------ *
 *  Logiciel de gestion de parc — location de matériel médical
 *  Prototype interactif (données en mémoire)
 * ------------------------------------------------------------------ */

/* ---------- helpers ---------- */
const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Date du jour réelle (avant : date de démonstration figée au 16/06/2026).
const TODAY = toISO(new Date());
const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmtFR = (s) => { if (!s) return "—"; const d = parseISO(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const dayBefore = (s) => { const d = parseISO(s); d.setDate(d.getDate() - 1); return toISO(d); };
const MONTHS = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const WD = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"];

let _seq = 9000;
const newId = (prefix) => `${prefix}-${++_seq}`;

/* ====== TARIFS (modifiables ici) ====== */
const PRIX_PAR_ACCES_MOIS = 25;   // € par accès et par mois
const LICENCE_UNIQUE = 1500;      // € une seule fois, au tout premier paiement
const MOIS_ESSAI = 2;             // mois d'essai gratuits
const euros = (n) => `${(n || 0).toLocaleString("fr-FR")} €`;
const mensuel = (nb) => (nb || 0) * PRIX_PAR_ACCES_MOIS;
const premierPaiement = (nb) => LICENCE_UNIQUE + mensuel(nb);

function resStatus(r) {
  if (r.brouillon) return "brouillon";
  if (r.archived) return "archivée";
  if (!r.start || !r.end) return "brouillon";
  if (r.start > TODAY) return "à venir";
  if (r.end < TODAY) return "en retard";
  return "en cours";
}
function trStatus(t) {
  if (t.archived) return "terminé";
  if (t.date > TODAY) return "à venir";
  return "en cours";
}
// true when the product is already in the warehouse where the reservation picks it up
function transportDone(res, products) {
  const prod = products.find((p) => p.id === res.product);
  return prod ? prod.warehouse === res.warehouse : true;
}

function monthMatrix(year, month) {
  const first = new Date(year, month, 1);
  const startDay = (first.getDay() + 6) % 7; // lundi = 0
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < startDay; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

/* ---------- seed data ---------- */
const seedWarehouses = [
  { id: "LIE-01", name: "Entrepôt Nord", address: "12 rue des Lilas, 59000 Lille", archived: false , etb: "ETB-01" },
  { id: "LIE-02", name: "Entrepôt Sud", address: "8 av. de la Gare, 69003 Lyon", archived: false , etb: "ETB-01" },
  { id: "LIE-03", name: "Dépôt Central", address: "24 bd Haussmann, 75009 Paris", archived: false , etb: "ETB-01" },
];
const seedPartenaires = [
  { id: "PAR-1", name: "Pharmacie du Centre", address: "3 place du Marché, Lille", archived: false, etb: "ETB-01" },
  { id: "PAR-2", name: "Réseau de soins Nord", address: "18 rue Nationale, Lille", archived: false, etb: "ETB-01" },
];
const seedPatients = [
  { id: "PAT-1001", name: "Marguerite Lefèvre", address: "14 rue Victor Hugo, Lille", partenaire: "PAR-1", archived: false , etb: "ETB-01" },
  { id: "PAT-1002", name: "Henri Dubois", address: "Lyon", archived: false , etb: "ETB-01" },
  { id: "PAT-1003", name: "Camille Roux", address: "", archived: false , etb: "ETB-01" },
  { id: "PAT-1004", name: "Joseph Marchand", address: "Paris", archived: false , etb: "ETB-01" },
];
const seedProducts = [
  { id: "PRD-2001", name: "Fauteuil roulant Invacare", numParc: "P-0428", numSerie: "SN-99A21", prix: "1250", revision: { mode: "temps", every: 6, lastDate: "2025-11-01" }, category: "Fauteuil roulant", sub: "Manuel 4 roues", parts: ["Accoudoirs", "Repose-pieds"], warehouse: "LIE-01", archived: false , etb: "ETB-01" },
  { id: "PRD-2002", name: "Fauteuil électrique", numParc: "P-0512", numSerie: "SN-77C08", prix: "4300", revision: { mode: "usages", every: 5, lastCount: 0 }, category: "Fauteuil roulant", sub: "Électrique", parts: ["Joystick", "Batterie"], warehouse: "LIE-02", archived: false , etb: "ETB-01" },
  { id: "PRD-2003", name: "Lit médicalisé Volker", numParc: "P-0733", numSerie: "SN-11F45", prix: "2100", category: "Lit médicalisé", sub: "Électrique 3 fonctions", parts: ["Barrières", "Télécommande"], linked: ["PRD-2007"], warehouse: "LIE-02", archived: false , etb: "ETB-01" },
  { id: "PRD-2004", name: "Déambulateur Drive", category: "Aide à la marche", sub: "Déambulateur", parts: ["Panier", "Siège"], maintStatus: "reparation", warehouse: "LIE-03", archived: false , etb: "ETB-01" },
  { id: "PRD-2005", name: "Lève-personne", category: "Aide au transfert", sub: "Lève-personne mobile", parts: ["Sangle", "Vérin"], warehouse: "LIE-03", archived: false , etb: "ETB-01" },
  { id: "PRD-2006", name: "Concentrateur d'oxygène", category: "Assistance respiratoire", sub: "Concentrateur d'oxygène", parts: ["Lunettes O₂", "Humidificateur"], warehouse: "LIE-01", archived: false , etb: "ETB-01" },
  { id: "PRD-2007", name: "Matelas anti-escarres", category: "Prévention anti-escarres", sub: "Matelas à air", parts: ["Compresseur", "Housse"], warehouse: "LIE-02", archived: false , etb: "ETB-01" },
];
const seedReservations = [
  { id: "RES-3001", product: "PRD-2001", patient: "PAT-1001", warehouse: "LIE-01", start: "2026-06-10", end: "2026-06-22", note: "Sortie d'hospitalisation, livraison prioritaire.", pdf: "fiche_mesures_lefevre.pdf", archived: false , etb: "ETB-01" },
  { id: "RES-3002", product: "PRD-2003", patient: "PAT-1002", warehouse: "LIE-03", start: "2026-06-18", end: "2026-07-05", note: "Matériel à acheminer au Dépôt Central avant le début.", pdf: null, archived: false , etb: "ETB-01" },
  { id: "RES-3003", product: "PRD-2004", patient: "PAT-1003", warehouse: "LIE-03", start: "2026-06-14", end: "2026-06-20", note: "Rééducation domicile.", pdf: null, archived: false , etb: "ETB-01" },
  { id: "RES-3004", product: "PRD-2005", patient: "PAT-1004", warehouse: "LIE-03", start: "2026-06-02", end: "2026-06-12", note: "Retour non confirmé — à relancer.", pdf: null, archived: false , etb: "ETB-01" },
  { id: "RES-2980", product: "PRD-2002", patient: "PAT-1004", warehouse: "LIE-01", start: "2026-05-02", end: "2026-05-20", note: "", pdf: null, archived: true, returnWarehouse: "LIE-01" , etb: "ETB-01" },
];
const seedTransfers = [
  { id: "TRF-4001", product: "PRD-2002", from: "LIE-02", to: "LIE-01", date: "2026-06-19", archived: false , etb: "ETB-01" },
  { id: "TRF-4002", product: "PRD-2005", from: "LIE-03", to: "LIE-02", date: "2026-06-16", archived: false , etb: "ETB-01" },
  { id: "TRF-3990", product: "PRD-2001", from: "LIE-01", to: "LIE-03", date: "2026-05-30", archived: true , etb: "ETB-01" },
];
const SECTIONS = [
  { id: "reservations", label: "Réservations" },
  { id: "agenda", label: "Agenda" },
  { id: "tiers", label: "Ajout de tiers" },
  { id: "inventaire", label: "Inventaire" },
  { id: "maintenance", label: "Maintenance" },
  { id: "stats", label: "Statistiques" },
  { id: "transport", label: "Transfert" },
];
// Offres d'abonnement proposées aux établissements.
const PLANS = [
  { id: "essentiel", label: "Essentiel", price: 49,  desc: "Jusqu'à 100 matériels · 2 accès" },
  { id: "pro",       label: "Pro",       price: 99,  desc: "Matériels illimités · 10 accès" },
  { id: "illimite",  label: "Illimité",  price: 199, desc: "Tout illimité · support prioritaire" },
];
// États possibles d'un abonnement, avec leur style visuel.
const SUB_STATUS = {
  actif:     { label: "Actif",       cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" },
  essai:     { label: "Période d'essai", cls: "bg-sky-50 text-sky-700 ring-sky-600/20" },
  suspendu:  { label: "Suspendu",    cls: "bg-amber-50 text-amber-700 ring-amber-600/20" },
  annule:    { label: "Résilié",     cls: "bg-rose-50 text-rose-700 ring-rose-600/20" },
};
// Abonnement par défaut si un établissement n'en a pas encore.
const DEFAULT_SUB = { plan: "pro", status: "essai", since: "2026-10-01", nextBilling: "2026-11-01" };
const planOf = (id) => PLANS.find((p) => p.id === id) || PLANS[1];

const seedEstablishments = [
  { id: "ETB-01", name: "CHU de Paris", identifiant: "chu-paris", code: "CHP-4821", archived: false, subscription: { plan: "illimite", status: "actif", since: "2026-01-15", nextBilling: "2026-11-15" } },
  { id: "ETB-02", name: "Clinique du Parc — Lyon", identifiant: "clinique-parc-lyon", code: "CPL-3308", archived: false, subscription: { plan: "pro", status: "actif", since: "2026-03-01", nextBilling: "2026-11-01" } },
  { id: "ETB-03", name: "Domicile Santé Lille", identifiant: "domicile-sante-lille", code: "DSL-9156", archived: false, subscription: { plan: "essentiel", status: "essai", since: "2026-09-20", nextBilling: "2026-10-20" } },
];
const seedAccesses = [
  { id: "ACC-01", establishmentId: "ETB-01", label: "Service logistique", identifiant: "logistique", code: "LOG-2207", sections: ["reservations","agenda","tiers","inventaire","maintenance","stats","transport"], singleDevice: true, activeDevice: "Poste-2F9A", archived: false },
  { id: "ACC-02", establishmentId: "ETB-01", label: "Accueil réservations", identifiant: "accueil", code: "ACR-5530", sections: ["reservations"], singleDevice: true, activeDevice: null, archived: false },
  { id: "ACC-03", establishmentId: "ETB-02", label: "Coordination soins", identifiant: "coordination", code: "COO-8841", sections: ["reservations","agenda"], singleDevice: false, activeDevice: null, archived: false },
  { id: "ACC-04", establishmentId: "ETB-03", label: "Direction", identifiant: "direction", code: "DIR-1190", sections: ["reservations","agenda","tiers","inventaire","maintenance","stats","transport"], singleDevice: true, activeDevice: null, archived: false },
];

/* ---------- visual primitives ---------- */
const STATUS_STYLE = {
  "en cours":  "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  "à venir":   "bg-sky-50 text-sky-700 ring-sky-600/20",
  "en retard": "bg-rose-50 text-rose-700 ring-rose-600/20",
  "archivée":  "bg-slate-100 text-slate-500 ring-slate-400/20",
  "terminé":   "bg-slate-100 text-slate-500 ring-slate-400/20",
  "brouillon": "bg-amber-50 text-amber-700 ring-amber-600/20",
};
function Status({ s }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLE[s] || STATUS_STYLE["archivée"]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {s}
    </span>
  );
}

function Barcode({ code }) {
  const bars = [];
  let x = 0;
  const src = (code + code).slice(0, 22);
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    const w = (c % 4) + 1;
    bars.push(<rect key={i} x={x} y={0} width={w} height={34} />);
    x += w + ((c % 3) + 1);
  }
  return (
    <svg viewBox={`0 0 ${x} 34`} className="h-9 w-full text-slate-800" preserveAspectRatio="none" fill="currentColor">
      {bars}
    </svg>
  );
}
function QrFake({ code, px = 88 }) {
  const size = 21;
  let h = 2166136261;
  for (const ch of code) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let state = h >>> 0 || 123456789;
  const rng = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
  const rects = [];
  const finder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      let on;
      if (finder(r, c)) {
        const lr = r < 7 ? r : r - (size - 7);
        const lc = c < 7 ? c : c - (size - 7);
        on = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else on = rng() > 0.52;
      if (on) rects.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} />);
    }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={px} height={px} className="text-slate-900" fill="currentColor" shapeRendering="crispEdges">
      <rect x={0} y={0} width={size} height={size} fill="white" />
      {rects}
    </svg>
  );
}

/* ---------- Logo MedPark ---------- */
const MEDPARK_LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAACo+klEQVR4Xux9B3hlV3X1Ore+qq7pxfa4jm2MKaYG24SaBELTUAIBUkxoIfwhgUCSGZECSSAJJKE3A6GMaKF3e8DYGNztGdfpXV16/d17z/m/tc+5moEAwRUDb5MXyU8aSe++e3ZZe+21gZ71rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvWsZz3rWc961rOe9axnPetZz3rWs571rGc961nPetaznvXsHjN1j/2knt2jZoxRW7ZsUdiyBQAfx9sW8PnxLeMGCuYe/cU9+0n2k85J77r37J4zHvixrVv98y+5JIAx3s/9k41R/Df8t5s3b/75/13PfqLxfdi6dcw3hg/4mw1+4jU1Bmqrgb/VjPmbjVz3X8pgGvTug1+oqc3GqB2AUkplAPgQe9PrXjp400nnltvLK0NzJku7EVABUAjKZlWWeetT1S28+n37XqVUZxuQ5v9uszHeDkyoCWzSvezg5zIeeG90dEJdcAEypRQju3sfeKZ1/PA1+73vH1jbdYfcPBjwlAoSIMuAiaVfQocwhs1GqXH+jF+KDOGX0mv9CpgaM8ab8FSW3yabX/ayyo3P/t0HdUvVjeX+0hMHCsWH+J4qZIE/0NJad5FC6RRZlqKbdVVZ6245TQ6Emd7tZ9n1xbnWFaum565+1TNfcCC/Pudfsjm49IIt+U3ds+OM2dKZW3aoTd7E0nsABPir9z5r+eiGbScvGx14VCHEyVFQOCGO4tWJqWXGKCiEUF7Fbzbbe7ppclt7YWD39H7vstc+5zdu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";
function LogoMark({ size = 40, className = "" }) {
  return (
    <img
      src={MEDPARK_LOGO}
      width={size}
      height={size}
      alt="MedPark"
      className={className}
      style={{ objectFit: "contain", display: "block" }}
      draggable={false}
    />
  );
}

function LogoLoader({ label = "Chargement…" }) {
  return (
    <div className="flex min-h-full w-full flex-col items-center justify-center gap-3 text-sm text-slate-400">
      <div className="mp-loader"><div className="mp-halo" /><img src={MEDPARK_LOGO} alt="MedPark" /></div>
      {label && <span>{label}</span>}
    </div>
  );
}

function AnimatedNumber({ value, format = (n) => Math.round(n).toLocaleString("fr-FR"), duration = 650 }) {
  const [disp, setDisp] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current, to = value;
    if (from === to) { setDisp(to); return; }
    const start = performance.now();
    cancelAnimationFrame(rafRef.current);
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setDisp(from + (to - from) * e);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, duration]);
  return <>{format(disp)}</>;
}

/* ---------- Scan caméra (QR + code-barres) ---------- */
// Code "physique" d'un produit : son code-barres/QR personnalisé, sinon son identifiant.
const produitCode = (p) => (p && (p.codeBarre || p.id)) || "";
// Retrouve un produit à partir d'un code scanné (code perso, identifiant, n° parc ou n° série).
function matchProduit(products, scanned) {
  const s = String(scanned || "").trim().toLowerCase();
  if (!s) return null;
  return products.find((p) => [p.codeBarre, p.id, p.numParc, p.numSerie]
    .filter(Boolean).some((v) => String(v).trim().toLowerCase() === s)) || null;
}

// Charge la librairie de scan (html5-qrcode) une seule fois, depuis le CDN.
let _qrLibPromise = null;
function loadQrLib() {
  if (typeof window !== "undefined" && window.Html5Qrcode) return Promise.resolve();
  if (_qrLibPromise) return _qrLibPromise;
  _qrLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { _qrLibPromise = null; reject(new Error("Lecteur de code indisponible (connexion ?).")); };
    document.head.appendChild(s);
  });
  return _qrLibPromise;
}

// Fenêtre de scan : ouvre la caméra, lit un QR ou un code-barres, renvoie le texte.
function CameraScanner({ open, onClose, onResult, title = "Scanner un code" }) {
  const [err, setErr] = useState("");
  const [starting, setStarting] = useState(true);
  const [manual, setManual] = useState("");
  const instRef = useRef(null);
  const regionId = "qr-reader-region";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErr(""); setStarting(true); setManual("");
    loadQrLib().then(() => {
      if (cancelled) return;
      const inst = new window.Html5Qrcode(regionId, { verbose: false });
      instRef.current = inst;
      return inst.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        (decoded) => {
          if (cancelled) return;
          cancelled = true;
          try { inst.stop().then(() => inst.clear()).catch(() => {}); } catch (e) {}
          onResult(String(decoded).trim());
        },
        () => {},
      ).then(() => { if (!cancelled) setStarting(false); });
    }).catch((e) => { if (!cancelled) { setErr(e.message || "Caméra indisponible."); setStarting(false); } });
    return () => {
      cancelled = true;
      const inst = instRef.current;
      if (inst) { try { inst.stop().then(() => inst.clear()).catch(() => {}); } catch (e) {} }
      instRef.current = null;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="text-base font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
        </div>
        <div className="p-4">
          <div id={regionId} className="mx-auto w-full overflow-hidden rounded-lg bg-slate-900" style={{ minHeight: 230 }} />
          {starting && !err && <p className="mt-3 text-center text-sm text-slate-500">Démarrage de la caméra… autorisez l'accès si demandé.</p>}
          {err && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{err} Saisissez le code à la main ci-dessous.</p>}
          <div className="mt-4">
            <div className="mb-1 text-xs font-medium text-slate-500">Ou saisir le code manuellement</div>
            <div className="flex gap-2">
              <input value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => e.key === "Enter" && manual.trim() && onResult(manual.trim())} className={`${inputCls} plex-mono`} placeholder="Code…" />
              <button disabled={!manual.trim()} onClick={() => manual.trim() && onResult(manual.trim())} className="shrink-0 rounded-lg bg-teal-700 px-3 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">OK</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="mp-modal-back fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className={`mp-modal-card mt-10 w-full ${wide ? "max-w-3xl" : "max-w-lg"} rounded-2xl bg-white shadow-xl ring-1 ring-slate-200`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}
const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20";

/* ---------- reusable month calendar ---------- */
function MiniCalendar({ year, month, occupied = new Set(), onPrev, onNext }) {
  const cells = monthMatrix(year, month);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between px-1">
        <button onClick={onPrev} className="rounded-md p-1 text-slate-400 hover:bg-slate-100"><ChevronRight className="rotate-180" size={16} /></button>
        <span className="text-sm font-semibold text-slate-700">{MONTHS[month]} {year}</span>
        <button onClick={onNext} className="rounded-md p-1 text-slate-400 hover:bg-slate-100"><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WD.map((w) => <div key={w} className="py-1 text-[10px] font-medium uppercase text-slate-400">{w}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const iso = toISO(d);
          const busy = occupied.has(iso);
          const isToday = iso === TODAY;
          return (
            <div key={i} className={`flex h-8 items-center justify-center rounded-md text-xs
              ${busy ? "bg-rose-100 font-semibold text-rose-700" : "text-slate-600 hover:bg-slate-50"}
              ${isToday ? "ring-2 ring-teal-500" : ""}`}>
              {d.getDate()}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-3 px-1 text-[11px] text-slate-400">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-rose-200" /> occupé</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded ring-2 ring-teal-500" /> aujourd'hui</span>
      </div>
    </div>
  );
}

/* ================================================================== *
 *  MAIN APP
 * ================================================================== */
function MainApp({ store, setStore, access, mode, onExit }) {
  const sections = access.sections;
  const NAV = [
    { id: "reservations", label: "Réservations", icon: ClipboardList, subs: [
      { id: "res-list", label: "Voir les réservations" },
      { id: "res-new", label: "Nouvelle réservation" },
      { id: "res-archive", label: "Archivé / Passé" },
    ]},
    { id: "agenda", label: "Agenda", icon: CalendarDays, subs: [
      { id: "agenda-current", label: "En cours / à venir" },
      { id: "agenda-archive", label: "Archivé / Passé" },
    ]},
    { id: "tiers", label: "Ajout de tiers", icon: Boxes, subs: [
      { id: "tiers-materiel", label: "Fauteuils / Matériels" },
      { id: "tiers-patients", label: "Patients / Clients" },
      { id: "tiers-partenaires", label: "Partenaires" },
      { id: "tiers-lieux", label: "Lieux de stockage" },
      { id: "tiers-navettes", label: "Navettes" },
      { id: "tiers-archive", label: "Archivé / Passé" },
    ]},
    { id: "inventaire", label: "Inventaire", icon: Warehouse, subs: [
      { id: "inventaire-stock", label: "Stock par entrepôt" },
    ]},
    { id: "maintenance", label: "Maintenance", icon: Wrench, subs: [
      { id: "maintenance-parc", label: "État du parc" },
      { id: "maintenance-revisions", label: "À réviser / réparer" },
    ]},
    { id: "stats", label: "Statistiques", icon: BarChart3, subs: [
      { id: "stats-vue", label: "Vue d'ensemble" },
    ]},
    { id: "transport", label: "Transfert", icon: Truck, subs: [
      { id: "transport-magasinier", label: "Vue magasinier" },
      { id: "transport-current", label: "Transferts en cours / à venir" },
      { id: "transport-archive", label: "Archivé / Passé" },
    ]},
  ].filter((s) => sections.includes(s.id));

  const [open, setOpen] = useState(() => Object.fromEntries(NAV.map((s) => [s.id, true])));
  const [view, setView] = useState(NAV[0]?.subs[0]?.id || "res-list");
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === "undefined" ? true : window.innerWidth >= 768));
  const closeOnMobile = () => { if (typeof window !== "undefined" && window.innerWidth < 768) setSidebarOpen(false); };
  const [toast, setToast] = useState(null);
  const [resDraft, setResDraft] = useState(null);   // brouillon de réservation en cours d'édition

  // Data is scoped to the current establishment: all accesses of the same
  // establishment share these records; other establishments don't see them.
  const etbId = access.establishmentId;
  const scoped = useMemo(() => ({
    ...store,
    products: store.products.filter((p) => p.etb === etbId),
    patients: store.patients.filter((p) => p.etb === etbId),
    partenaires: (store.partenaires || []).filter((p) => p.etb === etbId),
    warehouses: store.warehouses.filter((w) => w.etb === etbId),
    reservations: store.reservations.filter((r) => r.etb === etbId),
    transfers: store.transfers.filter((t) => t.etb === etbId),
  }), [store, etbId]);

  const notify = (msg) => { setToast(msg); setTimeout(() => setToast(null), 2600); };
  const productName = (id) => scoped.products.find((p) => p.id === id)?.name || id;
  const patientName = (id) => scoped.patients.find((p) => p.id === id)?.name || id;
  const whName = (id) => scoped.warehouses.find((w) => w.id === id)?.name || id;


  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-slate-50">
      {/* Fond sombre quand le menu est ouvert sur mobile */}
      {sidebarOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 md:hidden" onClick={() => setSidebarOpen(false)} />}
      {/* Menu latéral — tiroir sur mobile, fixe sur ordinateur */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-72 max-w-[85%] flex-col border-r border-slate-200 bg-white md:static md:z-auto md:w-64 md:max-w-none md:shrink-0 ${sidebarOpen ? "flex" : "hidden"}`}>
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
          <LogoMark size={36} />
          <div className="min-w-0">
            <div className="text-sm font-semibold leading-tight text-slate-800">MedPark</div>
            <div className="truncate text-[11px] font-medium text-teal-700">{access.establishmentName}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {NAV.map((sec) => {
            const Icon = sec.icon;
            const isOpen = open[sec.id];
            const activeSec = sec.subs.some((s) => s.id === view);
            return (
              <div key={sec.id}>
                <div className={`flex items-center rounded-lg ${activeSec ? "bg-teal-50" : "hover:bg-slate-50"}`}>
                  <button
                    onClick={() => { setOpen((o) => ({ ...o, [sec.id]: true })); setView(sec.subs[0].id); closeOnMobile(); }}
                    className={`flex flex-1 items-center gap-3 rounded-l-lg px-3 py-2 text-left text-sm font-medium ${activeSec ? "text-teal-800" : "text-slate-700"}`}>
                    <Icon size={17} className={activeSec ? "text-teal-600" : "text-slate-400"} />
                    <span className="flex-1">{sec.label}</span>
                  </button>
                  <button
                    onClick={() => setOpen((o) => ({ ...o, [sec.id]: !o[sec.id] }))}
                    aria-label={isOpen ? "Replier" : "Déplier"}
                    className="rounded-r-lg px-2.5 py-2 text-slate-400 hover:text-slate-600">
                    <ChevronDown size={15} className={`transition-transform ${isOpen ? "" : "-rotate-90"}`} />
                  </button>
                </div>
                {isOpen && (
                  <div className="mp-reveal ml-4 mt-0.5 space-y-0.5 border-l border-slate-100 pl-3">
                    {sec.subs.map((sub) => (
                      <button
                        key={sub.id}
                        onClick={() => { if (sub.id === "res-new") setResDraft(null); setView(sub.id); closeOnMobile(); }}
                        className={`block w-full rounded-md px-3 py-1.5 text-left text-[13px] ${view === sub.id ? "bg-teal-50 font-medium text-teal-800" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"}`}>
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 p-1">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500"><CircleUser size={18} /></div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-slate-700">{access.accessLabel}</div>
                <div className="plex-mono truncate text-[11px] text-slate-400">{access.establishmentName}</div>
              </div>
            </div>
            {onExit && (
              <button onClick={onExit} title={mode === "preview" ? "Quitter l'aperçu" : "Quitter le logiciel"} className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><LogOut size={16} /></button>
            )}
          </div>
        </div>
      </aside>
      {/* Content */}
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        {mode === "preview" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 md:px-6">
            <span className="flex items-center gap-2"><Eye size={15} /> Aperçu de l'accès — <strong className="font-semibold">{access.establishmentName}</strong> · {access.accessLabel}</span>
            <button onClick={onExit} className="rounded-md bg-amber-100 px-2.5 py-1 text-xs font-medium hover:bg-amber-200">Quitter l'aperçu</button>
          </div>
        )}
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:px-6">
          <button className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => setSidebarOpen((v) => !v)} aria-label="Afficher/masquer le menu"><Menu size={20} /></button>
          <div className="text-sm text-slate-400">
            {view.startsWith("res") ? "Réservations" : view.startsWith("agenda") ? "Agenda" : view.startsWith("tiers") ? "Ajout de tiers" : view.startsWith("inventaire") ? "Inventaire" : view.startsWith("maintenance") ? "Maintenance" : view.startsWith("stats") ? "Statistiques" : view.startsWith("acces") ? "Gestion des accès" : "Transfert"}
          </div>
          {mode === "session" && (
            <button onClick={onExit} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50">
              <LogOut size={15} /> Se déconnecter
            </button>
          )}
        </header>

        <div key={view} className="mp-page flex-1 px-4 py-6 md:px-8">
          {view === "res-list" && <ResList notify={notify} go={setView} onEditDraft={(r) => { setResDraft(r); setView("res-new"); }} />}
          {view === "res-new" && <ResNew notify={notify} go={setView} draft={resDraft} onDone={() => setResDraft(null)} />}
          {view === "res-archive" && <ResArchive notify={notify} />}
          {view === "agenda-current" && <Agenda archived={false} notify={notify} />}
          {view === "agenda-archive" && <Agenda archived={true} notify={notify} />}
          {view === "tiers-materiel" && <TiersMateriel store={scoped} setStore={setStore} notify={notify} helpers={{ whName }} etbId={etbId} />}
          {view === "tiers-patients" && <TiersSimple store={scoped} setStore={setStore} notify={notify} kind="patients" etbId={etbId} />}
          {view === "tiers-partenaires" && <TiersSimple store={scoped} setStore={setStore} notify={notify} kind="partenaires" etbId={etbId} />}
          {view === "tiers-lieux" && <TiersSimple store={scoped} setStore={setStore} notify={notify} kind="warehouses" etbId={etbId} />}
          {view === "tiers-navettes" && <Navettes notify={notify} />}
          {view === "tiers-archive" && <TiersArchive notify={notify} />}
          {view === "inventaire-stock" && <Inventaire notify={notify} />}
          {view === "maintenance-parc" && <Maintenance notify={notify} mode="parc" />}
          {view === "maintenance-revisions" && <Maintenance notify={notify} mode="revisions" />}
          {view === "stats-vue" && <Stats notify={notify} />}
          {view === "transport-current" && <Transport notify={notify} archived={false} />}
          {view === "transport-magasinier" && <Magasinier notify={notify} />}
          {view === "transport-archive" && <Transport notify={notify} archived={true} />}
        </div>
      </main>

      {toast && (
        <div className="mp-toast fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

/* ---------- Documents PDF (fiche réparation, inventaire, bon de livraison) ---------- */
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SHEET_STYLES = `
*{box-sizing:border-box}
body{font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1e293b;margin:0;padding:28px;font-size:13px;line-height:1.45}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f766e;padding-bottom:12px;margin-bottom:20px}
.co{font-size:18px;font-weight:700;color:#0f766e}
.doc{font-size:15px;font-weight:600;margin-top:2px}
.meta{text-align:right;color:#64748b;font-size:12px}
h2.sec{font-size:14px;margin:22px 0 8px;color:#0f172a;border-left:3px solid #0f766e;padding-left:8px}
table{width:100%;border-collapse:collapse;margin-top:6px}
th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #e2e8f0;vertical-align:top}
thead th{background:#f1f5f9;font-size:11px;text-transform:uppercase;letter-spacing:.03em;color:#475569}
.card{border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-bottom:12px;page-break-inside:avoid}
.card-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.num{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:#0f766e;color:#fff;font-size:12px;font-weight:700}
.card-h .title{font-weight:700;font-size:14px}
.tag{margin-left:auto;font-family:monospace;font-size:11px;background:#f1f5f9;padding:2px 8px;border-radius:999px;color:#475569}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:6px 0}
.lbl{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.03em;color:#94a3b8;margin-bottom:1px}
.motif{margin-top:8px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:8px 10px}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:30px}
.sign .line{border-top:1px solid #94a3b8;padding-top:4px;font-size:11px;color:#64748b;margin-top:46px}
.foot{margin-top:26px;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:8px}
.empty{color:#94a3b8}
@media print{body{padding:0}@page{margin:16mm}}
`;
function sheetHeader(title, sub) {
  const co = esc(db.getEtablissementName() || "MedPark");
  return `<div class="hdr"><div><div class="co">${co}</div><div class="doc">${esc(title)}</div></div><div class="meta">Édité le ${fmtFR(TODAY)}${sub ? `<br>${esc(sub)}` : ""}</div></div>`;
}
function openPrintSheet(title, inner, filename) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const fn = ((filename || title || "document").replace(/[^\w\-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "document") + ".pdf";
  const extraCss = `
    body{padding:0}
    #sheet{padding:28px;max-width:900px;margin:0 auto}
    .ov{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.35);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);transition:opacity .4s ease}
    .ov.hide{opacity:0;pointer-events:none}
    .choice{background:#fff;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.28);padding:26px 24px;width:300px;max-width:90vw;text-align:center;animation:pop .45s cubic-bezier(.16,1,.3,1) both}
    @keyframes pop{from{opacity:0;transform:translateY(18px) scale(.94)}to{opacity:1;transform:none}}
    .choice .ic{width:52px;height:52px;border-radius:14px;background:#ecfdf5;color:#0f766e;display:grid;place-items:center;margin:0 auto 12px;font-size:26px}
    .choice h3{margin:0 0 3px;font-size:16px;color:#0f172a}
    .choice p{margin:0 0 16px;font-size:12px;color:#94a3b8;word-break:break-word}
    .cbtn{width:100%;justify-content:center;display:inline-flex;align-items:center;gap:8px;border:0;cursor:pointer;font-weight:600;border-radius:11px;padding:12px;font-size:14px;margin-top:8px;transition:.15s}
    .cprimary{background:#0f766e;color:#fff;box-shadow:0 8px 20px rgba(15,118,110,.3)}.cprimary:hover{background:#0b5a54}
    .cghost{background:#fff;color:#334155;border:1px solid #e2e8f0}.cghost:hover{background:#f8fafc}
    .clink{display:block;margin:14px auto 0;font-size:12px;color:#64748b;text-decoration:underline;cursor:pointer;background:none;border:0}
    .fbar{position:fixed;left:50%;bottom:20px;transform:translateX(-50%) translateY(160%);z-index:30;display:flex;gap:8px;background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:8px;box-shadow:0 14px 34px rgba(0,0,0,.18);transition:transform .45s cubic-bezier(.16,1,.3,1)}
    .fbar.show{transform:translateX(-50%) translateY(0)}
    .fbtn{display:inline-flex;align-items:center;gap:8px;border:0;cursor:pointer;font-weight:600;border-radius:999px;padding:11px 20px;font-size:13px;transition:.15s}
    .fprimary{background:#0f766e;color:#fff}.fprimary:hover{background:#0b5a54}
    .fghost{background:#fff;color:#334155;border:1px solid #e2e8f0}.fghost:hover{background:#f8fafc}
    .spin{width:15px;height:15px;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;border-radius:50%;display:inline-block;animation:sp .7s linear infinite;vertical-align:-2px}
    @keyframes sp{to{transform:rotate(360deg)}}
    @media print{.ov,.fbar{display:none !important}#sheet{padding:0;max-width:none}}
  `;
  const script = `(function(){
    var fn=${JSON.stringify(fn)};
    function load(src){return new Promise(function(res,rej){var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=rej;document.head.appendChild(s);});}
    var ready=Promise.all([
      load('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'),
      load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')
    ]);
    var ov=document.getElementById('ov'), fbar=document.getElementById('fbar'), busy=false;
    function reveal(){ if(ov){ ov.classList.add('hide'); setTimeout(function(){ov.style.display='none';},420); } fbar.classList.add('show'); }
    function doPrint(){ window.print(); }
    document.getElementById('see').onclick=reveal;
    document.getElementById('pr').onclick=doPrint;
    document.getElementById('pr2').onclick=doPrint;
    function doDownload(btn){
      if(busy) return; busy=true; var original=btn.innerHTML;
      btn.innerHTML='<span class="spin"></span> Préparation du PDF…';
      var t0=Date.now();
      ready.then(function(){return html2canvas(document.getElementById('sheet'),{scale:2,backgroundColor:'#ffffff',useCORS:true});})
      .then(function(canvas){
        var jsPDF=window.jspdf.jsPDF, pdf=new jsPDF('p','mm','a4');
        var pw=pdf.internal.pageSize.getWidth(), ph=pdf.internal.pageSize.getHeight();
        var iw=pw, ih=canvas.height*pw/canvas.width, img=canvas.toDataURL('image/jpeg',0.92);
        var left=ih,pos=0; pdf.addImage(img,'JPEG',0,pos,iw,ih); left-=ph;
        while(left>0){pos-=ph;pdf.addPage();pdf.addImage(img,'JPEG',0,pos,iw,ih);left-=ph;}
        var wait=Math.max(0,650-(Date.now()-t0));
        setTimeout(function(){ pdf.save(fn); btn.innerHTML='✓ PDF téléchargé';
          setTimeout(function(){ btn.innerHTML=original; busy=false; reveal(); },1300); },wait);
      }).catch(function(){ btn.innerHTML=original; busy=false; alert('Téléchargement indisponible. Utilisez « Imprimer » puis « Enregistrer en PDF ».'); });
    }
    document.getElementById('dl').onclick=function(){doDownload(this);};
    document.getElementById('dl2').onclick=function(){doDownload(this);};
  })();`;
  w.document.open();
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${SHEET_STYLES}${extraCss}</style></head><body><div id="sheet">${inner}</div><div class="ov" id="ov"><div class="choice"><div class="ic">📄</div><h3>Votre document est prêt</h3><p>${esc(title)}</p><button class="cbtn cprimary" id="dl">⬇ Télécharger en PDF</button><button class="cbtn cghost" id="pr">🖨 Imprimer</button><button class="clink" id="see">Voir le document</button></div></div><div class="fbar" id="fbar"><button class="fbtn fprimary" id="dl2">⬇ Télécharger en PDF</button><button class="fbtn fghost" id="pr2">🖨 Imprimer</button></div><scr` + `ipt>${script}</scr` + `ipt></body></html>`);
  w.document.close();
  return true;
}
function printFicheReparation(items, whName) {
  const cards = items.map((p, i) => `
    <div class="card">
      <div class="card-h"><span class="num">${i + 1}</span><span class="title">${esc(p.name)}</span>${p.numParc ? `<span class="tag">N° ${esc(p.numParc)}</span>` : ""}</div>
      <div class="grid2">
        <div><span class="lbl">Catégorie</span>${esc(p.category || "—")}${p.sub ? ` · ${esc(p.sub)}` : ""}</div>
        <div><span class="lbl">Emplacement</span>${esc(whName(p.warehouse) || "—")}</div>
        <div><span class="lbl">N° de série</span>${esc(p.numSerie || "—")}</div>
        <div><span class="lbl">Code</span><span style="font-family:monospace">${esc(p.codeBarre || p.id)}</span></div>
      </div>
      <div class="motif"><span class="lbl">Motif de la réparation</span>${esc(p.motifMaint || "Non précisé")}</div>
      <div class="sign"><div class="line">Travaux effectués / pièces changées</div><div class="line">Technicien · date</div></div>
    </div>`).join("");
  const inner = sheetHeader("Fiche de réparation", `${items.length} matériel(s) à réparer`) + (items.length ? cards : `<p class="empty">Aucun matériel en réparation.</p>`);
  openPrintSheet("Fiche de réparation — MedPark", inner, "fiche-reparation");
}
function printInventaire(products, warehouses) {
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";
  const groups = warehouses.map((w) => ({ name: w.name, items: products.filter((p) => p.warehouse === w.id) }));
  const orphan = products.filter((p) => !p.warehouse || !warehouses.some((w) => w.id === p.warehouse));
  if (orphan.length) groups.push({ name: "Sans entrepôt", items: orphan });
  const section = (g) => `
    <h2 class="sec">${esc(g.name)} — ${g.items.length} matériel(s)</h2>
    ${g.items.length ? `<table><thead><tr><th>Nom</th><th>N° parc</th><th>Catégorie</th><th>État</th></tr></thead><tbody>
      ${g.items.map((p) => `<tr><td>${esc(p.name)}</td><td style="font-family:monospace">${esc(p.numParc || "—")}</td><td>${esc(p.category || "—")}${p.sub ? ` · ${esc(p.sub)}` : ""}</td><td>${p.maintStatus === "reparation" ? "En réparation" : "En service"}</td></tr>`).join("")}
      </tbody></table>` : `<p class="empty">Vide.</p>`}`;
  const inner = sheetHeader("Inventaire du parc", `${products.length} matériel(s) · ${warehouses.length} entrepôt(s)`)
    + groups.map(section).join("")
    + `<div class="foot">Total : ${products.length} matériel(s) répartis sur ${warehouses.length} entrepôt(s).</div>`;
  openPrintSheet("Inventaire — MedPark", inner, "inventaire");
}
function printBonLivraison(res, prod, pat, helpers, sigs) {
  const sigLivreur = sigs && sigs.livreur;
  const signature = sigs && sigs.client;
  const { productName, patientName, whName } = helpers;
  const inner = sheetHeader("Bon de livraison", `Réf. ${res.id}`) + `
    <table>
      <tr><th style="width:38%">Matériel</th><td>${esc(productName(res.product))}</td></tr>
      <tr><th>N° de parc · série</th><td style="font-family:monospace">${esc(prod?.numParc || "—")} · ${esc(prod?.numSerie || "—")}</td></tr>
      <tr><th>Livré à</th><td>${esc(patientName(res.patient))}${pat?.address ? ` — ${esc(pat.address)}` : ""}</td></tr>
      <tr><th>Lieu de retrait</th><td>${esc(whName(res.warehouse))}</td></tr>
      <tr><th>Période de location</th><td>${fmtFR(res.start)} → ${fmtFR(res.end)}</td></tr>
      <tr><th>Retour prévu</th><td>${esc(res.returnWh ? whName(res.returnWh) : whName(res.warehouse))}</td></tr>
      ${res.note ? `<tr><th>Note</th><td>${esc(res.note)}</td></tr>` : ""}
    </table>
    <div class="sign"><div class="line">Signature livreur${sigLivreur ? `<br><img src="${sigLivreur}" style="max-height:70px;margin-top:4px"/>` : ""}</div><div class="line">Signature client${signature ? `<br><img src="${signature}" style="max-height:70px;margin-top:4px"/>` : ""}</div></div>`;
  openPrintSheet("Bon de livraison — MedPark", inner, "bon-livraison-" + res.id);
}

/* ---------- header bits ---------- */
function PageTitle({ title, sub, action }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-800">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-400">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/* ================== Réservations : liste ================== */
function ResList({ notify, go, onEditDraft }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("date");
  const [viewMode, setViewMode] = useState(() => (typeof window !== "undefined" && window.innerWidth < 768) ? "grid" : "list");
  const [scanOpen, setScanOpen] = useState(false);
  const [detail, setDetail] = useState(null);
  const [vue, setVue] = useState("actives");   // actives | brouillons

  const [products, setProducts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);

  // Charge réservations + listes de référence depuis la base.
  const reload = async () => {
    setLoading(true);
    try {
      const [prods, pats, whs, res] = await Promise.all([
        db.listProduits(), db.listTiers("patients"), db.listEntrepots(), db.listReservations(),
      ]);
      setProducts(prods); setPatients(pats); setWarehouses(whs); setReservations(res);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const productName = (id) => products.find((p) => p.id === id)?.name || id;
  const patientName = (id) => patients.find((p) => p.id === id)?.name || id;
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id;
  const helpers = { productName, patientName, whName };
  const store = { products, patients, warehouses, reservations };

  const notArchived = reservations.filter((r) => !r.archived);
  const activeRes = notArchived.filter((r) => !r.brouillon);
  const draftRes = notArchived.filter((r) => r.brouillon);
  let rows = vue === "brouillons" ? draftRes : activeRes;
  if (q.trim()) {
    const t = q.toLowerCase();
    rows = rows.filter((r) =>
      [r.id, productName(r.product), patientName(r.patient), whName(r.warehouse)]
        .join(" ").toLowerCase().includes(t));
  }
  rows = [...rows].sort((a, b) =>
    sort === "date" ? (a.start || "").localeCompare(b.start || "")
    : sort === "produit" ? productName(a.product).localeCompare(productName(b.product))
    : resStatus(a).localeCompare(resStatus(b)));
  const openRow = (r) => r.brouillon ? (onEditDraft && onEditDraft(r)) : setDetail(r);

  const endReservation = async (res, returnWh) => {
    try {
      await db.endReservation(res.id, returnWh, TODAY);
      await db.setProduitEntrepot(res.product, returnWh);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    setDetail(null);
    notify("Réservation clôturée et archivée.");
  };
  const archiveReservation = async (res) => {
    try {
      await db.setReservationArchived(res.id, true);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    setDetail(null);
    notify("Réservation archivée. Vous pouvez en créer une nouvelle.");
  };

  return (
    <div>
      <PageTitle title="Voir les réservations" sub={vue === "brouillons" ? `${draftRes.length} brouillon(s)` : `${activeRes.length} réservation(s) active(s)`} />
      <div className="mb-3 flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium w-fit">
        <button onClick={() => setVue("actives")} className={`rounded-md px-3 py-1.5 ${vue === "actives" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Actives ({activeRes.length})</button>
        <button onClick={() => setVue("brouillons")} className={`rounded-md px-3 py-1.5 ${vue === "brouillons" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Brouillons ({draftRes.length})</button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (produit, patient, code…)" className={`${inputCls} pl-9`} />
        </div>
        <button onClick={() => setScanOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <ScanLine size={16} /> Scanner
        </button>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="date">Trier par date</option>
          <option value="produit">Trier par produit</option>
          <option value="statut">Trier par statut</option>
        </select>
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
          <button onClick={() => setViewMode("list")} title="Vue liste" className={`rounded-md p-1.5 ${viewMode === "list" ? "bg-teal-50 text-teal-700" : "text-slate-400 hover:text-slate-600"}`}><ListIcon size={16} /></button>
          <button onClick={() => setViewMode("cards")} title="Vue cartes" className={`rounded-md p-1.5 ${viewMode === "cards" ? "bg-teal-50 text-teal-700" : "text-slate-400 hover:text-slate-600"}`}><LayoutGrid size={16} /></button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty icon={ClipboardList} msg="Aucune réservation ne correspond." />
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <button key={r.id} onClick={() => openRow(r)} className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-teal-300 hover:shadow-md">
              <div className="mb-3 flex items-center justify-between">
                <span className="plex-mono text-[11px] text-slate-400">{r.id}</span>
                <Status s={resStatus(r)} />
              </div>
              <div className="mb-3 text-base font-semibold text-slate-800">{r.product ? productName(r.product) : "(matériel non défini)"}</div>
              <dl className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2 text-slate-600"><Users size={14} className="text-slate-400" />{patientName(r.patient)}</div>
                <div className="flex items-center gap-2 text-slate-600"><Warehouse size={14} className="text-slate-400" />{whName(r.warehouse)}</div>
                <div className="flex items-center gap-2 text-slate-500"><Calendar size={14} className="text-slate-400" />{fmtFR(r.start)} → {fmtFR(r.end)}</div>
              </dl>
              <div className="mt-3 border-t border-slate-100 pt-3">
                {transportDone(r, store.products) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Check size={12} /> Transport effectué</span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20"><Truck size={12} /> Transport non effectué</span>
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Produit</th>
                <th className="px-4 py-3 font-medium">Patient / Client</th>
                <th className="px-4 py-3 font-medium">Lieu</th>
                <th className="px-4 py-3 font-medium">Période</th>
                <th className="px-4 py-3 font-medium">Transport</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} onClick={() => openRow(r)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-4 py-3"><Status s={resStatus(r)} /></td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">{r.product ? productName(r.product) : "(matériel non défini)"}</div>
                    <div className="plex-mono text-[11px] text-slate-400">{r.id}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{patientName(r.patient)}</td>
                  <td className="px-4 py-3 text-slate-500">{whName(r.warehouse)}</td>
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtFR(r.start)} → {fmtFR(r.end)}</td>
                  <td className="px-4 py-3">
                    {transportDone(r, store.products) ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Check size={12} /> Effectué</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20"><Truck size={12} /> Non effectué</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* scan caméra */}
      <CameraScanner open={scanOpen} onClose={() => setScanOpen(false)} title="Scanner un matériel"
        onResult={(code) => {
          setScanOpen(false);
          const p = matchProduit(store.products.filter((x) => !x.archived), code);
          if (!p) { notify("Aucun matériel ne correspond à ce code."); return; }
          const res = store.reservations.find((r) => !r.archived && !r.brouillon && r.product === p.id);
          if (res) setDetail(res); else notify(`${p.name} : aucune réservation en cours.`);
        }} />

      {/* detail */}
      <ResDetail res={detail} onClose={() => setDetail(null)} onEnd={endReservation} onArchive={archiveReservation} store={store} helpers={helpers} />
      {/* end detail */}
    </div>
  );
}

/* ---------- Pad de signature (doigt / souris) ---------- */
function SignaturePad({ onChange, height = 150 }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const last = useRef({ x: 0, y: 0 });
  const empty = useRef(true);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, rect.width) * ratio;
    canvas.height = Math.max(1, rect.height) * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, []);
  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const t = e.touches && e.touches[0] ? e.touches[0] : e;
    return { x: t.clientX - rect.left, y: t.clientY - rect.top };
  };
  const start = (e) => { e.preventDefault(); drawing.current = true; last.current = pos(e); };
  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    empty.current = false;
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (onChange) onChange(empty.current ? null : canvasRef.current.toDataURL("image/png"));
  };
  const clear = () => {
    const canvas = canvasRef.current;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    empty.current = true;
    if (onChange) onChange(null);
  };
  return (
    <div>
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: height + "px", touchAction: "none" }}
        className="rounded-lg border border-slate-300 bg-white"
        onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end}
        onTouchStart={start} onTouchMove={move} onTouchEnd={end}
      />
      <div className="mt-1 flex items-center justify-between">
        <span className="text-[11px] text-slate-400">Signez dans le cadre avec le doigt</span>
        <button type="button" onClick={clear} className="text-xs font-medium text-slate-500 hover:text-slate-700">Effacer</button>
      </div>
    </div>
  );
}

function ResDetail({ res, onClose, onEnd, onArchive, store, helpers }) {
  const [closing, setClosing] = useState(false);
  const [returnWh, setReturnWh] = useState("");
  const [bon, setBon] = useState(false);
  const [sig, setSig] = useState(null);
  const [sigLiv, setSigLiv] = useState(null);
  useEffect(() => { setClosing(false); setBon(false); setSig(null); setSigLiv(null); setReturnWh(res?.returnWh || ""); }, [res]);
  if (!res) return null;
  const { productName, patientName, whName } = helpers;
  const prod = store.products.find((p) => p.id === res.product);
  const pat = store.patients.find((p) => p.id === res.patient);
  return (
    <Modal open={!!res} onClose={onClose} title={`Réservation ${res.id}`} wide>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-lg font-semibold text-slate-800">{productName(res.product)}</h4>
            <Status s={resStatus(res)} />
          </div>
          <Row label="Patient / Client" value={patientName(res.patient)} />
          <Row label="Lieu de retrait" value={whName(res.warehouse)} />
          <Row label="Lieu de retour prévu" value={res.returnWh ? whName(res.returnWh) : "Même lieu que le retrait"} />
          <Row label="Période" value={`${fmtFR(res.start)} → ${fmtFR(res.end)}`} />
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">Transport</div>
            <div className="mt-1">
              {transportDone(res, store.products) ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Check size={12} /> Transport effectué — matériel sur place</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20"><Truck size={12} /> Transport non effectué — à acheminer vers {whName(res.warehouse)}</span>
              )}
            </div>
          </div>
          {res.note && <Row label="Note" value={res.note} />}
          {res.pdf && (
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
              <FileText size={15} className="text-rose-500" /><span className="plex-mono truncate">{res.pdf}</span>
            </div>
          )}
          <button onClick={() => { setSig(null); setSigLiv(null); setBon(true); }} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <FileText size={15} /> Générer le bon de livraison
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 p-4">
          {!closing ? (
            <>
              <p className="mb-3 text-sm text-slate-500">
                Une réservation en cours n'est pas modifiable. Clôturez-la pour la renvoyer en entrepôt — elle sera archivée et restera consultable.
              </p>
              <button onClick={() => setClosing(true)} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800">
                Fin de réservation
              </button>
              <div className="my-3 border-t border-slate-200" />
              <p className="mb-2 text-xs text-slate-400">Erreur de saisie (mauvaise période, doublon…) ? Archivez la réservation, puis créez-en une nouvelle. Le stock n'est pas modifié.</p>
              <button onClick={() => onArchive(res)} className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
                Archiver la réservation
              </button>
            </>
          ) : (
            <>
              <Field label="Entrepôt de dépôt au retour">
                <select value={returnWh} onChange={(e) => setReturnWh(e.target.value)} className={inputCls}>
                  <option value="">Sélectionner…</option>
                  {store.warehouses.filter((w) => !w.archived).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </Field>
              <div className="mt-3 flex gap-2">
                <button onClick={() => setClosing(false)} className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 hover:bg-white">Annuler</button>
                <button disabled={!returnWh} onClick={() => onEnd(res, returnWh)} className="flex-1 rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">
                  Confirmer le retour
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <Modal open={bon} onClose={() => { setBon(false); setSig(null); setSigLiv(null); }} title="Bon de livraison" wide>
        <div id="bon-livraison" className="rounded-lg border border-slate-200 p-5">
          <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-4">
            <div>
              <div className="text-lg font-semibold text-slate-800">Bon de livraison</div>
              <div className="plex-mono text-xs text-slate-400">Réf. {res.id}</div>
            </div>
            <div className="text-right text-xs text-slate-400">Émis le {fmtFR(TODAY)}</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div><div className="text-xs uppercase tracking-wide text-slate-400">Matériel</div><div className="font-medium text-slate-800">{productName(res.product)}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-400">N° de parc</div><div className="plex-mono text-slate-700">{prod?.numParc || "—"} · série {prod?.numSerie || "—"}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-400">Livré à</div><div className="font-medium text-slate-800">{patientName(res.patient)}</div><div className="text-slate-500">{pat?.address || "Adresse non renseignée"}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-400">Lieu de retrait</div><div className="text-slate-700">{whName(res.warehouse)}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-400">Période de location</div><div className="text-slate-700">{fmtFR(res.start)} → {fmtFR(res.end)}</div></div>
            <div><div className="text-xs uppercase tracking-wide text-slate-400">Retour prévu</div><div className="text-slate-700">{res.returnWh ? whName(res.returnWh) : whName(res.warehouse)}</div></div>
          </div>
          {res.note && <div className="mt-4 border-t border-slate-100 pt-3 text-sm"><span className="text-xs uppercase tracking-wide text-slate-400">Note </span><span className="text-slate-600">{res.note}</span></div>}
          <div className="mt-6 grid grid-cols-1 gap-6 border-t border-slate-100 pt-4 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs text-slate-400">Signature livreur</div>
              <SignaturePad onChange={setSigLiv} />
            </div>
            <div>
              <div className="mb-1 text-xs text-slate-400">Signature client</div>
              <SignaturePad onChange={setSig} />
            </div>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button onClick={() => printBonLivraison(res, prod, pat, helpers, { livreur: sigLiv, client: sig })} className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"><FileText size={15} /> Générer le PDF{(sig || sigLiv) ? " (signé)" : ""}</button>
        </div>
      </Modal>
    </Modal>
  );
}
function Row({ label, value }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className="text-sm text-slate-700">{value}</div>
    </div>
  );
}

/* ================== Réservations : nouvelle ================== */
function ResNew({ notify, go, draft, onDone }) {
  const [f, setF] = useState(() => draft ? {
    product: draft.product || "", patient: draft.patient || "", warehouse: draft.warehouse || "",
    returnWh: draft.returnWh || draft.returnWarehouse || "", start: draft.start || "", end: draft.end || "",
    note: draft.note || "", pdf: draft.pdf || null,
  } : { product: "", patient: "", warehouse: "", returnWh: "", start: "", end: "", note: "", pdf: null });
  const [cal, setCal] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [qpOpen, setQpOpen] = useState(false);
  const [qp, setQp] = useState({ name: "", address: "" });

  const [products, setProducts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [navettes, setNavettes] = useState([]);
  const [etbId, setEtbId] = useState(null);
  const [saving, setSaving] = useState(false);

  // Charge les listes (produits, patients, lieux), les réservations et les navettes.
  const reload = async () => {
    try {
      const [prods, pats, whs, res, nav, eid] = await Promise.all([
        db.listProduits(), db.listTiers("patients"), db.listEntrepots(), db.listReservations(), db.listNavettes(), db.getEtablissementId(),
      ]);
      setProducts(prods); setPatients(pats); setWarehouses(whs); setReservations(res); setNavettes(nav); setEtbId(eid);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
  };
  useEffect(() => { reload(); }, []);

  const occupied = useMemo(() => {
    const set = new Set();
    if (!f.product) return set;
    reservations.filter((r) => r.product === f.product && !r.archived && !r.brouillon && r.id !== draft?.id && r.start && r.end).forEach((r) => {
      let d = parseISO(r.start); const end = parseISO(r.end);
      while (d <= end) { set.add(toISO(d)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    });
    return set;
  }, [f.product, reservations, draft]);

  // Blocage des doublons : conflit si le même produit est déjà réservé sur une période qui chevauche
  const conflict = useMemo(() => {
    if (!f.product || !f.start || !f.end || f.start > f.end) return null;
    return reservations.find((r) => r.product === f.product && !r.archived && !r.brouillon && r.id !== draft?.id && f.start <= r.end && r.start <= f.end) || null;
  }, [f.product, f.start, f.end, reservations, draft]);

  // Navette : le matériel sera-t-il au bon entrepôt à temps pour le retrait ?
  const navetteInfo = useMemo(() => {
    if (!f.product || !f.warehouse || !f.start) return null;
    const prod = products.find((p) => p.id === f.product);
    if (!prod) return null;
    // Où se trouvera le matériel juste avant la date de début ?
    const priors = reservations.filter((r) => r.product === f.product && !r.archived && !r.brouillon && r.id !== draft?.id && r.end && r.end <= f.start);
    let location, availableFrom;
    if (priors.length) {
      const last = priors.slice().sort((a, b) => b.end.localeCompare(a.end))[0];
      location = last.returnWh || last.returnWarehouse || last.warehouse;
      availableFrom = last.end;
    } else {
      location = prod.warehouse; availableFrom = null;
    }
    if (!location || location === f.warehouse) return null;   // déjà au bon endroit
    const nav = navettes.find((n) => (n.a === location && n.b === f.warehouse) || (n.b === location && n.a === f.warehouse)) || null;
    // Un jour de navette tombe-t-il entre la disponibilité et la date de début ?
    let feasible = false, nextDay = null;
    if (nav && nav.jours.length) {
      let d = parseISO(availableFrom || TODAY);
      d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);   // après le retour
      const target = parseISO(f.start);
      while (d <= target) {
        if (nav.jours.includes(isoWeekday(d))) { feasible = true; nextDay = toISO(d); break; }
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      }
    }
    return { location, availableFrom, nav, feasible, nextDay };
  }, [f.product, f.warehouse, f.start, reservations, navettes, products, draft]);

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id;
  const valid = f.product && f.patient && f.warehouse && f.start && f.end && f.start <= f.end && !conflict && !saving;

  const createQuickPatient = async () => {
    try {
      const created = await db.createTiers("patients", { name: qp.name, address: qp.address }, etbId);
      setPatients(await db.listTiers("patients"));
      set("patient", created.id);
      setQpOpen(false); setQp({ name: "", address: "" });
      notify("Patient créé et sélectionné.");
    } catch (e) {
      notify("Erreur : " + e.message);
    }
  };

  const linkedProducts = useMemo(() => {
    const prod = products.find((p) => p.id === f.product);
    return (prod?.linked || []).map((id) => products.find((x) => x.id === id)).filter((x) => x && !x.archived);
  }, [f.product, products]);

  // Enregistrer en brouillon (informations incomplètes autorisées).
  const saveDraft = async () => {
    if (!f.product) { notify("Choisissez au moins un matériel pour enregistrer un brouillon."); return; }
    setSaving(true);
    try {
      if (draft) await db.updateReservation(draft.id, { ...f, brouillon: true }, etbId);
      else await db.createReservations([{ ...f, brouillon: true }], etbId);
    } catch (e) { setSaving(false); notify("Erreur : " + e.message); return; }
    setSaving(false);
    notify("Brouillon enregistré.");
    onDone && onDone();
    go("res-list");
  };

  const submit = async () => {
    if (conflict) { notify("Réservation bloquée : le matériel est déjà réservé sur cette période."); return; }
    setSaving(true);
    try {
      if (draft) {
        // finaliser un brouillon existant
        await db.updateReservation(draft.id, { ...f, brouillon: false }, etbId);
      } else {
        const toAdd = [{ ...f, brouillon: false }];
        let skipped = 0;
        linkedProducts.forEach((lp) => {
          const c = reservations.find((r) => r.product === lp.id && !r.archived && !r.brouillon && f.start <= r.end && r.start <= f.end);
          if (c) { skipped++; return; }
          toAdd.push({ ...f, product: lp.id, brouillon: false });
        });
        await db.createReservations(toAdd, etbId);
      }
    } catch (e) {
      setSaving(false);
      notify("Erreur d'enregistrement : " + e.message);
      return;
    }
    setSaving(false);
    notify(draft ? "Réservation finalisée." : "Réservation créée.");
    onDone && onDone();
    go("res-list");
  };

  return (
    <div>
      <PageTitle title={draft ? "Finaliser le brouillon" : "Nouvelle réservation"} sub="Tout est connecté : la réservation alimente l'agenda et le stock." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <Field label="Produit">
            <select value={f.product} onChange={(e) => set("product", e.target.value)} className={inputCls}>
              <option value="">Choisir un matériel…</option>
              {products.filter((p) => !p.archived && !p.brouillon).map((p) => <option key={p.id} value={p.id}>{p.name} — {p.sub}</option>)}
            </select>
          </Field>
          {linkedProducts.length > 0 && (
            <div className="rounded-lg bg-teal-50 px-3 py-2.5 text-xs text-teal-800">
              <div className="mb-1 flex items-center gap-1.5 font-medium"><Link2 size={13} /> Réservés ensemble (même patient, mêmes dates) :</div>
              <ul className="space-y-1">
                <li className="flex items-center gap-2"><span className="font-medium">{products.find((p) => p.id === f.product)?.name}</span><span className="text-teal-600">— {whName(products.find((p) => p.id === f.product)?.warehouse)}</span></li>
                {linkedProducts.map((lp) => (
                  <li key={lp.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{lp.name}</span>
                    <span className="text-teal-600">— {whName(lp.warehouse)}</span>
                    {f.warehouse && lp.warehouse !== f.warehouse && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800"><Truck size={10} /> entrepôt différent — transfert à prévoir</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Date de début"><input type="date" value={f.start} onChange={(e) => set("start", e.target.value)} className={inputCls} /></Field>
            <Field label="Date de fin"><input type="date" value={f.end} onChange={(e) => set("end", e.target.value)} className={inputCls} /></Field>
          </div>
          {f.start && f.end && f.start > f.end && <p className="text-xs text-rose-600">La date de fin doit suivre la date de début.</p>}
          {conflict && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20">Ce matériel est déjà réservé sur une période qui chevauche ({fmtFR(conflict.start)} → {fmtFR(conflict.end)}). Choisissez une autre période ou un autre matériel.</p>}
          {navetteInfo && !navetteInfo.feasible && (
            <div className="rounded-lg bg-amber-50 px-3 py-2.5 text-xs text-amber-800 ring-1 ring-inset ring-amber-600/20">
              <div className="flex items-start gap-1.5"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                <span>
                  <strong>Attention — matériel pas au bon entrepôt.</strong> Après sa précédente location, ce matériel sera à <strong>{whName(navetteInfo.location)}</strong>{navetteInfo.availableFrom ? ` (retour le ${fmtFR(navetteInfo.availableFrom)})` : ""}, pas à <strong>{whName(f.warehouse)}</strong>.{" "}
                  {navetteInfo.nav
                    ? `La navette ne circule pas entre ces deux dates pour l'amener à temps (retrait prévu le ${fmtFR(f.start)}).`
                    : `Aucune navette ne relie ces deux entrepôts.`}{" "}
                  Il faudra l'acheminer autrement (magasinier, récupération sur place…).
                </span>
              </div>
            </div>
          )}
          {navetteInfo && navetteInfo.feasible && (
            <div className="rounded-lg bg-teal-50 px-3 py-2.5 text-xs text-teal-800 ring-1 ring-inset ring-teal-600/20">
              <div className="flex items-start gap-1.5"><Truck size={14} className="mt-0.5 shrink-0 text-teal-600" />
                <span>Le matériel sera à <strong>{whName(navetteInfo.location)}</strong> : la navette peut l'amener à <strong>{whName(f.warehouse)}</strong> dès le <strong>{fmtFR(navetteInfo.nextDay)}</strong>, avant le retrait du {fmtFR(f.start)}.</span>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Patient / Client">
              <div className="flex gap-2">
                <select value={f.patient} onChange={(e) => set("patient", e.target.value)} className={inputCls}>
                  <option value="">Sélectionner…</option>
                  {patients.filter((p) => !p.archived && !p.brouillon).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" onClick={() => setQpOpen(true)} title="Créer un patient" className="shrink-0 rounded-lg border border-slate-200 px-2.5 text-slate-500 hover:bg-slate-50"><Plus size={16} /></button>
              </div>
            </Field>
            <Field label="Lieu de retrait">
              <select value={f.warehouse} onChange={(e) => set("warehouse", e.target.value)} className={inputCls}>
                <option value="">Sélectionner…</option>
                {warehouses.filter((w) => !w.archived && !w.brouillon).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Lieu de retour prévu" hint="Modifiable en cours de réservation. Sert à anticiper les transferts.">
            <select value={f.returnWh} onChange={(e) => set("returnWh", e.target.value)} className={inputCls}>
              <option value="">Même lieu que le retrait</option>
              {warehouses.filter((w) => !w.archived && !w.brouillon).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </Field>
          <Field label="Note libre">
            <textarea value={f.note} onChange={(e) => set("note", e.target.value)} rows={3} className={inputCls} placeholder="Informations complémentaires…" />
          </Field>
          <Field label="Document PDF (ex : fiche de mesures)">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-3 text-sm text-slate-500 hover:border-teal-400 hover:bg-teal-50/40">
              <Upload size={16} className="text-slate-400" />
              {f.pdf ? <span className="plex-mono text-slate-700">{f.pdf}</span> : "Importer un PDF"}
              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => set("pdf", e.target.files?.[0]?.name || null)} />
            </label>
          </Field>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button onClick={() => { onDone && onDone(); go("res-list"); }} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
            <button disabled={!f.product || saving} onClick={saveDraft} title="Enregistrer même si des informations manquent" className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 enabled:hover:bg-amber-100 disabled:opacity-40"><FileText size={15} /> Enregistrer en brouillon</button>
            <button disabled={!valid} onClick={submit} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{draft ? "Finaliser la réservation" : "Créer la réservation"}</button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium text-slate-700">Disponibilité du produit</div>
          {f.product ? (
            <MiniCalendar year={cal.y} month={cal.m} occupied={occupied}
              onPrev={() => setCal((c) => c.m === 0 ? { y: c.y - 1, m: 11 } : { ...c, m: c.m - 1 })}
              onNext={() => setCal((c) => c.m === 11 ? { y: c.y + 1, m: 0 } : { ...c, m: c.m + 1 })} />
          ) : (
            <div className="grid h-48 place-items-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
              Sélectionnez un produit
            </div>
          )}
        </div>
      </div>

      <Modal open={qpOpen} onClose={() => setQpOpen(false)} title="Nouveau patient / partenaire">
        <div className="space-y-3">
          <Field label="Nom"><input autoFocus value={qp.name} onChange={(e) => setQp((s) => ({ ...s, name: e.target.value }))} className={inputCls} /></Field>
          <Field label="Adresse (optionnel)"><input value={qp.address} onChange={(e) => setQp((s) => ({ ...s, address: e.target.value }))} className={inputCls} /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setQpOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!qp.name.trim()} onClick={createQuickPatient} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Créer et sélectionner</button>
        </div>
      </Modal>
    </div>
  );
}
function ResArchive({ notify }) {
  const [rows, setRows] = useState([]);
  const [products, setProducts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    setLoading(true);
    try {
      const [res, prods, pats, whs] = await Promise.all([
        db.listReservations(), db.listProduits(), db.listTiers("patients"), db.listEntrepots(),
      ]);
      setRows(res.filter((r) => r.archived));
      setProducts(prods); setPatients(pats); setWarehouses(whs);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const productName = (id) => products.find((p) => p.id === id)?.name || id;
  const patientName = (id) => patients.find((p) => p.id === id)?.name || id;
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id;

  const restore = async (id) => {
    try {
      await db.setReservationArchived(id, false);
      await reload();
      notify("Réservation désarchivée — de nouveau active.");
    } catch (e) {
      notify("Erreur : " + e.message);
    }
  };
  return (
    <div>
      <PageTitle title="Réservations archivées" sub={loading ? "Chargement depuis la base…" : "Jamais supprimées — toujours consultables."} />
      {loading ? null : rows.length === 0 ? <Empty icon={Archive} msg="Aucune réservation archivée." /> : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr>{["Code", "Produit", "Patient", "Période", "Retour", ""].map((h, i) => <th key={i} className="px-4 py-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="plex-mono px-4 py-3 text-slate-400">{r.id}</td>
                  <td className="px-4 py-3 font-medium text-slate-700">{productName(r.product)}</td>
                  <td className="px-4 py-3 text-slate-600">{patientName(r.patient)}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtFR(r.start)} → {fmtFR(r.end)}</td>
                  <td className="px-4 py-3 text-slate-500">{r.returnWarehouse ? whName(r.returnWarehouse) : "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => restore(r.id)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><RotateCcw size={13} /> Désarchiver</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ================== Agenda ================== */
function Agenda({ archived, notify }) {
  const [reservations, setReservations] = useState([]);
  const [products, setProducts] = useState([]);
  const [cal, setCal] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [filterProducts, setFilterProducts] = useState([]);
  const [statusFilter, setStatusFilter] = useState("tous");
  const [scanOpen, setScanOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [res, prods] = await Promise.all([db.listReservations(), db.listProduits()]);
        setReservations(res); setProducts(prods);
      } catch (e) {
        if (notify) notify("Erreur de connexion à la base : " + e.message);
      }
    })();
  }, []);

  const productName = (id) => products.find((p) => p.id === id)?.name || id;
  const events = reservations.filter((r) => r.archived === archived && !r.brouillon);
  const cells = monthMatrix(cal.y, cal.m);

  const visible = (r) => {
    if (filterProducts.length && !filterProducts.includes(r.product)) return false;
    if (!archived && statusFilter !== "tous" && resStatus(r) !== statusFilter) return false;
    return true;
  };
  const dayEvents = (iso) => events.filter((r) => visible(r) && r.start <= iso && iso <= r.end);
  const COLORS = ["bg-teal-500", "bg-amber-500", "bg-violet-500", "bg-rose-500", "bg-sky-500"];
  const colorFor = (pid) => COLORS[products.findIndex((p) => p.id === pid) % COLORS.length];

  const toggleProduct = (id) => setFilterProducts((f) => f.includes(id) ? f.filter((x) => x !== id) : [...f, id]);

  return (
    <div>
      <PageTitle title={archived ? "Agenda — archivé / passé" : "Agenda — en cours / à venir"}
        sub="Vue d'ensemble des disponibilités du parc." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button onClick={() => setScanOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"><ScanLine size={15} className="text-teal-600" /> Scanner</button>
        <Filter size={15} className="text-slate-400" />
        {products.filter((p) => !p.archived).map((p) => (
          <button key={p.id} onClick={() => toggleProduct(p.id)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${filterProducts.includes(p.id) ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
            <span className={`h-2 w-2 rounded-full ${colorFor(p.id)}`} />{p.name}
          </button>
        ))}
        {filterProducts.length > 0 && (
          <button onClick={() => setFilterProducts([])} className="text-xs text-slate-400 underline hover:text-slate-600">réinitialiser</button>
        )}
        {!archived && (
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} ml-auto w-auto`}>
            <option value="tous">Tous les statuts</option>
            <option value="en cours">En cours</option>
            <option value="à venir">À venir</option>
            <option value="en retard">En retard</option>
          </select>
        )}
      </div>

      <CameraScanner open={scanOpen} onClose={() => setScanOpen(false)} title="Scanner un matériel"
        onResult={(code) => {
          setScanOpen(false);
          const p = matchProduit(products, code);
          if (!p) { notify("Aucun matériel ne correspond à ce code."); return; }
          setFilterProducts([p.id]);
          const mine = reservations.filter((r) => r.product === p.id && !r.archived && !r.brouillon && r.start);
          const next = mine.filter((r) => r.end >= TODAY).sort((a, b) => a.start.localeCompare(b.start))[0]
            || mine.sort((a, b) => b.start.localeCompare(a.start))[0];
          if (next && next.start) { const d = parseISO(next.start); setCal({ y: d.getFullYear(), m: d.getMonth() }); }
          notify(next ? `${p.name} : réservation du ${fmtFR(next.start)}.` : `${p.name} : aucune réservation.`);
        }} />

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <button onClick={() => setCal((c) => c.m === 0 ? { y: c.y - 1, m: 11 } : { ...c, m: c.m - 1 })} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><ChevronRight className="rotate-180" size={18} /></button>
          <span className="text-base font-semibold text-slate-700">{MONTHS[cal.m]} {cal.y}</span>
          <button onClick={() => setCal((c) => c.m === 11 ? { y: c.y + 1, m: 0 } : { ...c, m: c.m + 1 })} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><ChevronRight size={18} /></button>
        </div>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg bg-slate-100">
          {WD.map((w) => <div key={w} className="bg-slate-50 py-2 text-center text-[11px] font-medium uppercase text-slate-400">{w}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={i} className="bg-white" />;
            const iso = toISO(d);
            const evs = dayEvents(iso);
            const isToday = iso === TODAY;
            return (
              <div key={i} className="min-h-[84px] bg-white p-1.5">
                <div className={`mb-1 text-xs ${isToday ? "inline-grid h-5 w-5 place-items-center rounded-full bg-teal-700 font-semibold text-white" : "text-slate-400"}`}>{d.getDate()}</div>
                <div className="space-y-1">
                  {evs.slice(0, 2).map((r) => (
                    <div key={r.id} className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium text-white ${colorFor(r.product)}`}>
                      {productName(r.product)}
                    </div>
                  ))}
                  {evs.length > 2 && <div className="text-[10px] text-slate-400">+{evs.length - 2}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================== Ajout de tiers : matériel ================== */
function TiersMateriel({ notify }) {
  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [etbId, setEtbId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [codeFor, setCodeFor] = useState(null);
  const emptyForm = { name: "", numParc: "", numSerie: "", codeBarre: "", prix: "", category: "Fauteuil roulant", sub: "", parts: "", linked: [], warehouse: "", photo: null, pdf: null };
  const [f, setF] = useState(emptyForm);
  const [scanField, setScanField] = useState(false);
  const [q, setQ] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [vue, setVue] = useState("parc");            // parc | brouillons
  const [repairFor, setRepairFor] = useState(null);   // matériel qu'on met en réparation
  const [repairMotif, setRepairMotif] = useState("");
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";

  // Charge les matériels + entrepôts depuis la base de données.
  const reload = async () => {
    setLoading(true);
    try {
      const [prods, whs, eid] = await Promise.all([
        db.listProduits(), db.listEntrepots(), db.getEtablissementId(),
      ]);
      setProducts(prods); setWarehouses(whs); setEtbId(eid);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const SUBS = {
    "Fauteuil roulant": ["Manuel 4 roues", "Manuel 6 roues", "Électrique", "Confort / coquille", "Pédiatrique"],
    "Lit médicalisé": ["Standard 1 fonction", "Hauteur variable", "Électrique 3 fonctions", "Bariatrique", "Pédiatrique"],
    "Aide à la marche": ["Déambulateur", "Rollator", "Cannes", "Béquilles", "Verticalisateur"],
    "Aide au transfert": ["Lève-personne mobile", "Lève-personne sur rail", "Disque de transfert", "Planche de transfert"],
    "Prévention anti-escarres": ["Matelas à air", "Matelas mousse", "Surmatelas", "Coussin de positionnement"],
    "Assistance respiratoire": ["Concentrateur d'oxygène", "Bouteille O₂", "Aspirateur de mucosités", "PPC / CPAP", "Nébuliseur"],
    "Hygiène & toilette": ["Chaise percée", "Chaise de douche", "Rehausseur WC", "Siège de bain", "Barre d'appui"],
    "Nutrition & perfusion": ["Pompe à nutrition", "Pompe à perfusion", "Pied à perfusion"],
    "Mobilité électrique": ["Scooter", "Tricycle adapté", "Poussette adaptée"],
    "Matériel de soin": ["Tensiomètre", "Pèse-personne", "Table de soins", "Adaptable de lit"],
  };
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const openNew = () => { setEditing(null); setF(emptyForm); setOpen(true); };
  const openEdit = (p) => {
    setEditing(p);
    setF({ name: p.name, numParc: p.numParc || "", numSerie: p.numSerie || "", codeBarre: p.codeBarre || "", prix: p.prix || "",
      category: p.category, sub: p.sub || "", parts: (p.parts || []).join(", "), linked: p.linked || [],
      warehouse: p.warehouse, photo: p.photo || null, pdf: p.pdf || null });
    setOpen(true);
  };

  const submit = async (asDraft = false) => {
    const fields = {
      name: f.name, numParc: f.numParc, numSerie: f.numSerie, codeBarre: f.codeBarre, prix: f.prix,
      category: f.category, sub: f.sub || (SUBS[f.category]?.[0] ?? ""),
      parts: f.parts.split(",").map((x) => x.trim()).filter(Boolean), linked: f.linked, warehouse: f.warehouse, photo: f.photo, pdf: f.pdf,
      brouillon: asDraft,
    };
    try {
      if (editing) {
        await db.updateProduit(editing.id, fields, etbId);
        notify(asDraft ? "Brouillon enregistré." : "Matériel enregistré.");
      } else {
        await db.createProduit(fields, etbId);
        notify(asDraft ? "Brouillon enregistré." : "Matériel ajouté et enregistré.");
      }
      await reload();
    } catch (e) {
      notify("Erreur d'enregistrement : " + e.message);
      return;
    }
    setOpen(false); setF(emptyForm);
  };
  const archive = async (id) => {
    try {
      await db.setProduitArchived(id, true);
      notify("Matériel archivé.");
      await reload();
    } catch (e) {
      notify("Erreur : " + e.message);
    }
  };
  // Mise en réparation directe (avec motif) / remise en service, depuis la carte.
  const confirmRepair = async () => {
    try {
      await db.setProduitMaintStatus(repairFor.id, "reparation", repairMotif.trim());
      await reload();
      notify("Matériel mis en réparation.");
    } catch (e) { notify("Erreur : " + e.message); return; }
    setRepairFor(null); setRepairMotif("");
  };
  const backInService = async (p) => {
    try {
      await db.setProduitMaintStatus(p.id, "ok");
      await reload();
      notify("Matériel remis en service.");
    } catch (e) { notify("Erreur : " + e.message); }
  };

  const active = products.filter((p) => !p.archived);
  const parc = active.filter((p) => !p.brouillon);
  const drafts = active.filter((p) => p.brouillon);
  const sourceList = vue === "brouillons" ? drafts : parc;
  const cats = Array.from(new Set(parc.map((p) => p.category).filter(Boolean))).sort();
  const t = q.trim().toLowerCase();
  const shownProducts = sourceList.filter((p) => {
    if (catFilter && p.category !== catFilter) return false;
    if (!t) return true;
    return [p.name, p.numParc, p.numSerie, p.category, p.sub, whName(p.warehouse)]
      .filter(Boolean).join(" ").toLowerCase().includes(t);
  });

  return (
    <div>
      <PageTitle title="Fauteuils / Matériels" sub={loading ? "Chargement depuis la base…" : `${parc.length} produit(s) au parc`}
        action={<button onClick={openNew} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Plus size={16} /> Ajouter un matériel</button>} />

      <div className="mb-3 flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium w-fit">
        <button onClick={() => setVue("parc")} className={`rounded-md px-3 py-1.5 ${vue === "parc" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Au parc ({parc.length})</button>
        <button onClick={() => setVue("brouillons")} className={`rounded-md px-3 py-1.5 ${vue === "brouillons" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Brouillons ({drafts.length})</button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (nom, n° parc, série, entrepôt…)" className={`${inputCls} pl-9`} />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">Toutes les catégories</option>
          {cats.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {!loading && shownProducts.length === 0 ? (
        <Empty icon={Package} msg="Aucun matériel ne correspond à votre recherche." />
      ) : (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shownProducts.map((p) => (
          <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
                  {p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" /> : <Package size={20} />}
                </div>
                <div>
                  <div className="flex items-center gap-2"><span className="font-semibold text-slate-800">{p.name || "(sans nom)"}</span>{p.brouillon && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">Brouillon</span>}</div>
                  <div className="text-xs text-slate-400">{p.category} · {p.sub}</div>
                </div>
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(p)} title="Modifier ce matériel" className="rounded-md p-1.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600"><Pencil size={15} /></button>
                <button onClick={() => archive(p.id)} title="Archiver ce matériel" className="rounded-md p-1.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500"><Archive size={15} /></button>
              </div>
            </div>
            <dl className="mb-3 space-y-1 text-xs text-slate-500">
              {p.numParc && <div className="flex justify-between"><dt className="text-slate-400">N° de parc</dt><dd className="plex-mono text-slate-600">{p.numParc}</dd></div>}
              {p.numSerie && <div className="flex justify-between"><dt className="text-slate-400">N° de série</dt><dd className="plex-mono text-slate-600">{p.numSerie}</dd></div>}
              {p.prix && <div className="flex justify-between"><dt className="text-slate-400">Prix d'achat</dt><dd className="text-slate-600">{p.prix} €</dd></div>}
              {p.pdf && <div className="flex items-center gap-1.5 text-slate-500"><FileText size={12} className="text-rose-500" /><span className="plex-mono truncate">{p.pdf}</span></div>}
            </dl>
            <div className="mb-3 flex flex-wrap gap-1">
              {p.parts.map((part) => <span key={part} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{part}</span>)}
            </div>
            {p.linked && p.linked.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                <Link2 size={11} className="text-teal-600" /> Associé à&nbsp;:
                {p.linked.map((lid) => { const lp = products.find((x) => x.id === lid); return <span key={lid} className="rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-700">{lp ? lp.name : lid}</span>; })}
              </div>
            )}
            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="flex items-center gap-1.5 text-xs text-slate-500"><MapPin size={13} className="text-slate-400" />{whName(p.warehouse)}</span>
              <button onClick={() => setCodeFor(p)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50">
                <QrCode size={14} /> Code
              </button>
            </div>
            <div className="mt-3 border-t border-slate-100 pt-3">
              {p.maintStatus === "reparation" ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-rose-700"><Wrench size={13} /> En réparation</div>
                  {p.motifMaint && <div className="rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">Motif : {p.motifMaint}</div>}
                  <button onClick={() => backInService(p)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"><Check size={13} /> Remettre en service</button>
                </div>
              ) : (
                <button onClick={() => { setRepairFor(p); setRepairMotif(""); }} className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"><Wrench size={13} /> Mettre en réparation</button>
              )}
            </div>
          </div>
        ))}
      </div>
      )}

      {/* modal mise en réparation (motif) */}
      <Modal open={!!repairFor} onClose={() => setRepairFor(null)} title={repairFor ? `Mettre en réparation — ${repairFor.name}` : ""}>
        <div className="space-y-3">
          <p className="text-sm text-slate-500">Indiquez le motif de la réparation : quoi réparer, où se situe le problème…</p>
          <Field label="Motif de la réparation">
            <textarea autoFocus value={repairMotif} onChange={(e) => setRepairMotif(e.target.value)} rows={3} className={inputCls} placeholder="Ex : Roue avant gauche voilée, frein à revoir…" />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setRepairFor(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button onClick={confirmRepair} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"><Wrench size={15} /> Mettre en réparation</button>
        </div>
      </Modal>

      {/* add modal */}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier le matériel" : "Ajouter un matériel"} wide>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Photo">
            <label className="flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 text-slate-400 hover:border-teal-400">
              {f.photo ? <img src={f.photo} alt="" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center text-xs"><Upload size={18} /> Importer</span>}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) set("photo", URL.createObjectURL(file)); }} />
            </label>
          </Field>
          <div className="space-y-3">
            <Field label="Nom"><input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder="Ex : Fauteuil roulant Invacare" /></Field>
            <Field label="Entrepôt de stockage">
              <select value={f.warehouse} onChange={(e) => set("warehouse", e.target.value)} className={inputCls}>
                <option value="">Sélectionner…</option>
                {warehouses.filter((w) => !w.brouillon).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Numéro de parc"><input value={f.numParc} onChange={(e) => set("numParc", e.target.value)} className={`${inputCls} plex-mono`} placeholder="ex : P-0428" /></Field>
          <Field label="Numéro de série"><input value={f.numSerie} onChange={(e) => set("numSerie", e.target.value)} className={`${inputCls} plex-mono`} placeholder="ex : SN-99A21" /></Field>
          <div className="sm:col-span-2">
            <Field label="Code-barres / QR existant" hint="Laissez vide pour générer un code. Ou scannez / collez une étiquette déjà posée sur le matériel.">
              <div className="flex gap-2">
                <input value={f.codeBarre} onChange={(e) => set("codeBarre", e.target.value)} className={`${inputCls} plex-mono`} placeholder="Scanner ou saisir un code existant…" />
                <button type="button" onClick={() => setScanField(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 hover:bg-slate-50"><ScanLine size={15} className="text-teal-600" /> Scanner</button>
              </div>
            </Field>
          </div>
          <Field label="Catégorie">
            <select value={f.category} onChange={(e) => set("category", e.target.value) || set("sub", "")} className={inputCls}>
              {Object.keys(SUBS).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Sous-catégorie">
            <select value={f.sub} onChange={(e) => set("sub", e.target.value)} className={inputCls}>
              <option value="">Par défaut</option>
              {(SUBS[f.category] || []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Prix d'achat (€)" hint="Pour les statistiques patrimoniales">
            <input type="number" value={f.prix} onChange={(e) => set("prix", e.target.value)} className={inputCls} placeholder="ex : 1250" />
          </Field>
          <Field label="Document PDF (facture, notice…)">
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-500 hover:border-teal-400 hover:bg-teal-50/40">
              <Upload size={15} className="text-slate-400" />
              {f.pdf ? <span className="plex-mono truncate text-slate-700">{f.pdf}</span> : "Importer un PDF"}
              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => set("pdf", e.target.files?.[0]?.name || null)} />
            </label>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Parties médicales associées" hint="Séparées par des virgules">
              <input value={f.parts} onChange={(e) => set("parts", e.target.value)} className={inputCls} placeholder="Accoudoirs, Repose-pieds…" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Matériels associés (réservés ensemble)" hint="Sélectionnez d'autres matériels du parc : réserver celui-ci les réservera aussi automatiquement.">
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {products.filter((p) => !p.archived && !p.brouillon && p.id !== editing?.id).length === 0 && <div className="px-1 py-2 text-xs text-slate-400">Aucun autre matériel dans le parc pour l'instant.</div>}
                {products.filter((p) => !p.archived && !p.brouillon && p.id !== editing?.id).map((p) => {
                  const on = f.linked.includes(p.id);
                  return (
                    <button type="button" key={p.id} onClick={() => set("linked", on ? f.linked.filter((x) => x !== p.id) : [...f.linked, p.id])} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50">
                      <span className={`grid h-4 w-4 place-items-center rounded border ${on ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300"}`}>{on && <Check size={12} />}</span>
                      <span className="flex-1">{p.name}</span>
                      <span className="plex-mono text-[11px] text-slate-400">{p.numParc || p.id}</span>
                    </button>
                  );
                })}
              </div>
            </Field>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!f.name} onClick={() => submit(true)} title="Enregistrer même si des informations manquent" className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 enabled:hover:bg-amber-100 disabled:opacity-40"><FileText size={15} /> Enregistrer en brouillon</button>
          <button disabled={!f.name || !f.warehouse} onClick={() => submit(false)} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{editing ? "Enregistrer" : "Ajouter (génère le code)"}</button>
        </div>
      </Modal>

      {/* code modal */}
      <Modal open={!!codeFor} onClose={() => setCodeFor(null)} title="Code produit — imprimable">
        {codeFor && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="font-semibold text-slate-800">{codeFor.name}</div>
            <div className="flex items-center gap-6 rounded-xl border border-slate-200 p-5">
              <QrFake code={produitCode(codeFor)} />
              <div className="w-40">
                <Barcode code={produitCode(codeFor)} />
                <div className="plex-mono mt-1 text-xs tracking-widest text-slate-600">{produitCode(codeFor)}</div>
              </div>
            </div>
            <p className="text-xs text-slate-400">{codeFor.codeBarre ? "Code-barres existant associé à ce matériel." : "Le scan de ce code ouvre la fiche produit et sa réservation en cours."}</p>
            <button onClick={() => window.print()} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900">Imprimer</button>
          </div>
        )}
      </Modal>

      {/* scan d'un code existant pour l'associer au matériel */}
      <CameraScanner open={scanField} onClose={() => setScanField(false)} title="Scanner le code du matériel"
        onResult={(code) => { set("codeBarre", code); setScanField(false); notify("Code associé au matériel."); }} />
    </div>
  );
}

/* ================== Ajout de tiers : patients / lieux ================== */
function TiersSimple({ notify, kind }) {
  const CFG = {
    patients:    { title: "Patients / Clients", unit: "patient(s)", prefix: "PAT", icon: Users, add: "Ajouter un patient / client" },
    warehouses:  { title: "Lieux de stockage", unit: "entrepôt(s)", prefix: "LIE", icon: Building2, add: "Ajouter un lieu de stockage" },
    partenaires: { title: "Partenaires", unit: "partenaire(s)", prefix: "PAR", icon: Building2, add: "Ajouter un partenaire" },
  }[kind];
  const isPatients = kind === "patients";
  const [list, setList] = useState([]);
  const [partners, setPartners] = useState([]);
  const [etbId, setEtbId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [vue, setVue] = useState("actifs");          // actifs | brouillons
  const partnerName = (id) => partners.find((p) => p.id === id)?.name;
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [f, setF] = useState({ name: "", address: "", partenaire: "" });

  // Charge la liste (et les partenaires, pour le menu déroulant des patients) depuis la base.
  const reload = async () => {
    setLoading(true);
    try {
      const [items, eid] = await Promise.all([db.listTiers(kind), db.getEtablissementId()]);
      setList(items); setEtbId(eid);
      if (isPatients) setPartners(await db.listTiers("partenaires"));
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, [kind]);

  const openNew = () => { setEditing(null); setF({ name: "", address: "", partenaire: "" }); setOpen(true); };
  const openEdit = (x) => { setEditing(x); setF({ name: x.name, address: x.address || "", partenaire: x.partenaire || "" }); setOpen(true); };
  const submit = async (asDraft = false) => {
    try {
      const payload = { ...f, brouillon: asDraft };
      if (editing) {
        await db.updateTiers(kind, editing.id, payload);
        notify(asDraft ? "Brouillon enregistré." : "Modifié et enregistré.");
      } else {
        await db.createTiers(kind, payload, etbId);
        notify(asDraft ? "Brouillon enregistré." : "Ajouté et enregistré.");
      }
      await reload();
    } catch (e) {
      notify("Erreur d'enregistrement : " + e.message);
      return;
    }
    setOpen(false); setF({ name: "", address: "", partenaire: "" });
  };
  const archive = async (id) => {
    try {
      await db.archiveTiers(kind, id);
      await reload();
    } catch (e) {
      notify("Erreur : " + e.message);
    }
  };
  const Icon = CFG.icon;
  const actifs = list.filter((x) => !x.brouillon);
  const drafts = list.filter((x) => x.brouillon);
  const source = vue === "brouillons" ? drafts : actifs;
  const tq = q.trim().toLowerCase();
  const shownList = source.filter((x) =>
    !tq || [x.name, x.address, isPatients ? partnerName(x.partenaire) : ""].filter(Boolean).join(" ").toLowerCase().includes(tq));

  return (
    <div>
      <PageTitle title={CFG.title} sub={loading ? "Chargement depuis la base…" : `${actifs.length} ${CFG.unit}`}
        action={<button onClick={openNew} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Plus size={16} /> Ajouter</button>} />
      <div className="mb-3 flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium w-fit">
        <button onClick={() => setVue("actifs")} className={`rounded-md px-3 py-1.5 ${vue === "actifs" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Actifs ({actifs.length})</button>
        <button onClick={() => setVue("brouillons")} className={`rounded-md px-3 py-1.5 ${vue === "brouillons" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Brouillons ({drafts.length})</button>
      </div>
      <div className="mb-4 relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Rechercher (nom${isPatients ? ", partenaire" : ", adresse"}…)`} className={`${inputCls} pl-9`} />
      </div>
      {!loading && shownList.length === 0 ? (
        <Empty icon={Icon} msg="Aucun résultat ne correspond à votre recherche." />
      ) : (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shownList.map((x) => (
          <div key={x.id} className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-400"><Icon size={16} /></div>
              <div>
                <div className="flex items-center gap-2"><span className="font-medium text-slate-800">{x.name || "(sans nom)"}</span>{x.brouillon && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">Brouillon</span>}</div>
                <div className="text-xs text-slate-400">{x.address || "Adresse non renseignée"}</div>
                {isPatients && x.partenaire && partnerName(x.partenaire) && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700"><Building2 size={10} /> {partnerName(x.partenaire)}</div>
                )}
                <div className="plex-mono mt-1 text-[11px] text-slate-300">{x.id}</div>
              </div>
            </div>
            <div className="flex gap-1">
              <button onClick={() => openEdit(x)} title="Modifier" className="rounded-md p-1.5 text-slate-300 hover:bg-slate-100 hover:text-slate-600"><Pencil size={15} /></button>
              <button onClick={() => archive(x.id)} title="Archiver" className="rounded-md p-1.5 text-slate-300 hover:bg-slate-100 hover:text-slate-500"><Archive size={15} /></button>
            </div>
          </div>
        ))}
      </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier" : CFG.add}>
        <div className="space-y-3">
          <Field label="Nom"><input value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value }))} className={inputCls} /></Field>
          <Field label={`Adresse${isPatients ? " (optionnel)" : ""}`}><input value={f.address} onChange={(e) => setF((s) => ({ ...s, address: e.target.value }))} className={inputCls} /></Field>
          {isPatients && (
            <Field label="Partenaire associé (optionnel)" hint="Rattacher ce patient à un partenaire (pharmacie, réseau…).">
              <select value={f.partenaire} onChange={(e) => setF((s) => ({ ...s, partenaire: e.target.value }))} className={inputCls}>
                <option value="">Aucun</option>
                {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!f.name} onClick={() => submit(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 enabled:hover:bg-amber-100 disabled:opacity-40"><FileText size={15} /> Enregistrer en brouillon</button>
          <button disabled={!f.name} onClick={() => submit(false)} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{editing ? "Enregistrer" : "Ajouter"}</button>
        </div>
      </Modal>
    </div>
  );
}

const JOURS_SEM = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [7, "Dim"]];
const joursLabel = (jours) => (jours || []).slice().sort((a, b) => a - b).map((j) => (JOURS_SEM.find((x) => x[0] === j) || [, "?"])[1]).join(", ");
// jour ISO 1=lundi … 7=dimanche à partir d'un objet Date
const isoWeekday = (d) => ((d.getDay() + 6) % 7) + 1;

/* ================== Navettes entre entrepôts ================== */
function Navettes({ notify }) {
  const [navettes, setNavettes] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ a: "", b: "", jours: [] });
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";

  const reload = async () => {
    setLoading(true);
    try {
      const [nav, whs] = await Promise.all([db.listNavettes(), db.listEntrepots()]);
      setNavettes(nav); setWarehouses(whs.filter((w) => !w.brouillon));
    } catch (e) { notify("Erreur de connexion à la base : " + e.message); }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const toggleJour = (j) => setF((s) => ({ ...s, jours: s.jours.includes(j) ? s.jours.filter((x) => x !== j) : [...s.jours, j] }));
  const openNew = () => { setF({ a: "", b: "", jours: [] }); setOpen(true); };
  const save = async () => {
    if (!f.a || !f.b) { notify("Choisissez les deux entrepôts reliés."); return; }
    if (f.a === f.b) { notify("Choisissez deux entrepôts différents."); return; }
    if (f.jours.length === 0) { notify("Choisissez au moins un jour de circulation."); return; }
    try { await db.createNavette(f.a, f.b, f.jours); await reload(); notify("Navette créée."); }
    catch (e) { notify("Erreur : " + e.message); return; }
    setOpen(false);
  };
  const remove = async (n) => {
    try { await db.deleteNavette(n.id); await reload(); notify("Navette supprimée."); }
    catch (e) { notify("Erreur : " + e.message); }
  };

  return (
    <div>
      <PageTitle title="Navettes entre entrepôts" sub="Liaisons régulières entre deux entrepôts. Elles servent à anticiper si un matériel peut arriver à temps pour une réservation."
        action={<button onClick={openNew} disabled={warehouses.length < 2} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40"><Plus size={16} /> Ajouter une navette</button>} />

      {warehouses.length < 2 && !loading && (
        <div className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">Il faut au moins deux lieux de stockage pour créer une navette.</div>
      )}

      {loading ? null : navettes.length === 0 ? (
        <Empty icon={Truck} msg="Aucune navette définie pour l'instant." />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {navettes.map((n) => (
            <div key={n.id} className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5">{whName(n.a)}</span>
                  <ArrowRight size={14} className="rotate-90 text-slate-400 sm:rotate-0" />
                  <span className="rounded-md bg-slate-100 px-2 py-0.5">{whName(n.b)}</span>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={13} className="text-teal-600" /> Circule : <span className="font-medium text-slate-700">{joursLabel(n.jours) || "—"}</span></div>
                <div className="mt-1 text-[11px] text-slate-400">La navette circule dans les deux sens.</div>
              </div>
              <button onClick={() => remove(n)} title="Supprimer" className="rounded-md p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><X size={16} /></button>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle navette">
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Entrepôt A">
              <select value={f.a} onChange={(e) => setF((s) => ({ ...s, a: e.target.value }))} className={inputCls}>
                <option value="">Sélectionner…</option>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <Field label="Entrepôt B">
              <select value={f.b} onChange={(e) => setF((s) => ({ ...s, b: e.target.value }))} className={inputCls}>
                <option value="">Sélectionner…</option>
                {warehouses.filter((w) => w.id !== f.a).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          </div>
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Jours de circulation</span>
            <div className="flex flex-wrap gap-2">
              {JOURS_SEM.map(([j, lbl]) => {
                const on = f.jours.includes(j);
                return (
                  <button type="button" key={j} onClick={() => toggleJour(j)} className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${on ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{lbl}</button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-400">Ex : une navette tous les mercredis = cochez « Mer ».</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button onClick={save} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">Créer la navette</button>
        </div>
      </Modal>
    </div>
  );
}

function TiersArchive({ notify }) {
  const [products, setProducts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [partenaires, setPartenaires] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);

  // Charge tous les éléments archivés depuis la base de données.
  const reload = async () => {
    setLoading(true);
    try {
      const [prods, pats, parts, whs] = await Promise.all([
        db.listProduitsArchived(),
        db.listTiersArchived("patients"),
        db.listTiersArchived("partenaires"),
        db.listTiersArchived("warehouses"),
      ]);
      setProducts(prods); setPatients(pats); setPartenaires(parts); setWarehouses(whs);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const restore = async (kind, id) => {
    try {
      if (kind === "products") await db.setProduitArchived(id, false);
      else await db.unarchiveTiers(kind, id);
      notify("Élément désarchivé.");
      await reload();
    } catch (e) {
      notify("Erreur : " + e.message);
    }
  };

  const groups = [
    { label: "Matériels retirés", items: products, icon: Package, kind: "products" },
    { label: "Anciens patients", items: patients, icon: Users, kind: "patients" },
    { label: "Anciens partenaires", items: partenaires, icon: Building2, kind: "partenaires" },
    { label: "Anciens lieux", items: warehouses, icon: Building2, kind: "warehouses" },
  ];
  const total = groups.reduce((a, g) => a + g.items.length, 0);
  return (
    <div>
      <PageTitle title="Tiers archivés" sub={loading ? "Chargement depuis la base…" : "Historique des éléments retirés ou désactivés."} />
      {loading ? null : total === 0 ? <Empty icon={Archive} msg="Aucun tiers archivé." /> : (
        <div className="space-y-6">
          {groups.filter((g) => g.items.length).map((g) => {
            const Icon = g.icon;
            return (
              <div key={g.label}>
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-600"><Icon size={15} className="text-slate-400" />{g.label}</div>
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {g.items.map((x) => (
                    <div key={x.id} className="flex items-center justify-between gap-3 border-b border-slate-50 px-4 py-2.5 text-sm last:border-0">
                      <span className="text-slate-700">{x.name}</span>
                      <div className="flex items-center gap-3">
                        <span className="plex-mono text-xs text-slate-300">{x.id}</span>
                        <button onClick={() => restore(g.kind, x.id)} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"><RotateCcw size={13} /> Désarchiver</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ================== Inventaire ================== */
function Inventaire({ notify }) {
  const [whFilter, setWhFilter] = useState("");
  const [q, setQ] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [correct, setCorrect] = useState(null);
  const [newWh, setNewWh] = useState("");

  const [allProducts, setAllProducts] = useState([]);
  const [allWarehouses, setAllWarehouses] = useState([]);
  const [reservations, setReservations] = useState([]);

  const reload = async () => {
    try {
      const [prods, whs, res] = await Promise.all([
        db.listProduits(), db.listEntrepots(), db.listReservations(),
      ]);
      setAllProducts(prods); setAllWarehouses(whs); setReservations(res);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
  };
  useEffect(() => { reload(); }, []);

  const whName = (id) => allWarehouses.find((w) => w.id === id)?.name || id;
  const warehouses = allWarehouses.filter((w) => !w.archived && !w.brouillon);
  const tq = q.trim().toLowerCase();
  const products = allProducts.filter((p) => !p.archived && !p.brouillon).filter((p) =>
    !tq || [p.name, p.numParc, p.numSerie, p.category, p.sub].filter(Boolean).join(" ").toLowerCase().includes(tq));
  const isOut = (pid) => reservations.some((r) => r.product === pid && !r.archived && r.start <= TODAY && TODAY <= r.end);

  const doCorrect = async () => {
    try {
      await db.setProduitEntrepot(correct.id, newWh);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify(`Emplacement de ${correct.name} corrigé.`);
    setCorrect(null); setNewWh("");
  };

  const shown = whFilter ? warehouses.filter((w) => w.id === whFilter) : warehouses;

  return (
    <div>
      <PageTitle title="Inventaire — stock par entrepôt" sub="Chaque matériel est suivi individuellement (numéro unique), sans notion de quantité globale."
        action={<button onClick={() => printInventaire(allProducts.filter((p) => !p.archived && !p.brouillon), warehouses)} className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"><FileText size={16} /> Exporter l'inventaire (PDF)</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un matériel (nom, n° parc, catégorie…)" className={`${inputCls} pl-9`} />
        </div>
        <button onClick={() => setScanOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><ScanLine size={16} className="text-teal-600" /> Scanner</button>
        <Filter size={15} className="text-slate-400" />
        <span className="text-sm text-slate-500">Entrepôt :</span>
        <select value={whFilter} onChange={(e) => setWhFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">Tous</option>
          {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        {q && <button onClick={() => setQ("")} className="text-xs text-slate-400 underline hover:text-slate-600">effacer</button>}
      </div>
      <CameraScanner open={scanOpen} onClose={() => setScanOpen(false)} title="Scanner un matériel"
        onResult={(code) => {
          setScanOpen(false);
          const p = matchProduit(allProducts, code);
          if (!p) { notify("Aucun matériel ne correspond à ce code."); return; }
          setQ(p.numParc || p.name); setWhFilter("");
          notify(`${p.name} — ${p.warehouse ? "rangé dans " + (allWarehouses.find((w) => w.id === p.warehouse)?.name || "?") : "sans entrepôt"}.`);
        }} />

      <div className="space-y-6">
        {shown.map((wh) => {
          const items = products.filter((p) => p.warehouse === wh.id);
          return (
            <div key={wh.id}>
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Warehouse size={16} className="text-slate-400" />{wh.name}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{items.length} matériel(s)</span>
                </div>
                <span className="text-xs text-slate-400">{wh.address}</span>
              </div>
              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-400">Aucun matériel dans cet entrepôt.</div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[600px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Matériel</th>
                        <th className="px-4 py-2.5 font-medium">N° de parc</th>
                        <th className="px-4 py-2.5 font-medium">Catégorie</th>
                        <th className="px-4 py-2.5 font-medium">Statut</th>
                        <th className="px-4 py-2.5 font-medium text-right">Emplacement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-700">{p.name}</td>
                          <td className="plex-mono px-4 py-2.5 text-slate-500">{p.numParc || "—"}</td>
                          <td className="px-4 py-2.5 text-slate-500">{p.category}</td>
                          <td className="px-4 py-2.5">
                            {isOut(p.id)
                              ? <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-600/20">En location</span>
                              : <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">En stock</span>}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button onClick={() => { setCorrect(p); setNewWh(""); }} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"><Pencil size={12} /> Corriger</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Modal open={!!correct} onClose={() => setCorrect(null)} title="Correction manuelle d'emplacement">
        {correct && (
          <>
            <p className="mb-3 text-sm text-slate-500">Réaffecter <span className="font-medium text-slate-700">{correct.name}</span> à un autre entrepôt (en cas d'erreur de stock). Emplacement actuel : {whName(correct.warehouse)}.</p>
            <Field label="Nouvel emplacement">
              <select value={newWh} onChange={(e) => setNewWh(e.target.value)} className={inputCls}>
                <option value="">Sélectionner…</option>
                {warehouses.filter((w) => w.id !== correct.warehouse).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setCorrect(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
              <button disabled={!newWh} onClick={doCorrect} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Corriger l'emplacement</button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}

/* ================== Maintenance : réparations & révisions ================== */
function Maintenance({ notify, mode }) {
  const [allProducts, setAllProducts] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";

  const reload = async () => {
    try {
      const [prods, res, whs] = await Promise.all([db.listProduits(), db.listReservations(), db.listEntrepots()]);
      setAllProducts(prods); setReservations(res); setWarehouses(whs);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
  };
  useEffect(() => { reload(); }, []);

  const products = allProducts.filter((p) => !p.archived && !p.brouillon);
  const usageCount = (pid) => reservations.filter((r) => r.product === pid && !r.brouillon).length;
  const monthsBetween = (isoA, isoB) => { const a = parseISO(isoA), b = parseISO(isoB); return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()); };
  const revisionDue = (p) => {
    if (!p.revision) return false;
    if (p.revision.mode === "temps") return monthsBetween(p.revision.lastDate || TODAY, TODAY) >= p.revision.every;
    return usageCount(p.id) - (p.revision.lastCount || 0) >= p.revision.every;
  };
  const revisionLabel = (p) => {
    if (!p.revision) return "—";
    if (p.revision.mode === "temps") {
      const done = monthsBetween(p.revision.lastDate || TODAY, TODAY);
      return `Tous les ${p.revision.every} mois · ${done}/${p.revision.every} écoulés`;
    }
    const used = usageCount(p.id) - (p.revision.lastCount || 0);
    return `Toutes les ${p.revision.every} locations · ${used}/${p.revision.every}`;
  };

  const [planFor, setPlanFor] = useState(null);
  const [pf, setPf] = useState({ mode: "temps", every: 6 });
  const [q, setQ] = useState("");
  const [repairFor, setRepairFor] = useState(null);
  const [repairMotif, setRepairMotif] = useState("");

  const toggleRepair = async (p) => {
    // mise en réparation -> on demande le motif ; remise en service -> direct
    if (p.maintStatus === "reparation") {
      try {
        await db.setProduitMaintStatus(p.id, "ok");
        await reload();
        notify("Matériel remis en service.");
      } catch (e) { notify("Erreur : " + e.message); }
    } else {
      setRepairFor(p); setRepairMotif("");
    }
  };
  const confirmRepair = async () => {
    try {
      await db.setProduitMaintStatus(repairFor.id, "reparation", repairMotif.trim());
      await reload();
      notify("Matériel mis en réparation.");
    } catch (e) { notify("Erreur : " + e.message); return; }
    setRepairFor(null); setRepairMotif("");
  };
  const openPlan = (p) => { setPlanFor(p); setPf(p.revision ? { mode: p.revision.mode, every: p.revision.every } : { mode: "temps", every: 6 }); };
  const savePlan = async () => {
    const rev = pf.mode === "temps" ? { mode: "temps", every: Number(pf.every), lastDate: TODAY } : { mode: "usages", every: Number(pf.every), lastCount: usageCount(planFor.id) };
    try {
      await db.setProduitRevision(planFor.id, rev);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify("Révision planifiée."); setPlanFor(null);
  };
  const markRevised = async (p) => {
    const rev = p.revision.mode === "temps" ? { ...p.revision, lastDate: TODAY } : { ...p.revision, lastCount: usageCount(p.id) };
    try {
      await db.setProduitRevision(p.id, rev);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify("Révision enregistrée — compteur remis à zéro.");
  };

  const alerts = products.filter((p) => p.maintStatus === "reparation" || revisionDue(p));
  const base = mode === "revisions" ? alerts : products;
  const tq = q.trim().toLowerCase();
  const rows = tq ? base.filter((p) => [p.name, p.numParc, p.category, p.sub].filter(Boolean).join(" ").toLowerCase().includes(tq)) : base;

  return (
    <div>
      <PageTitle
        title={mode === "revisions" ? "À réviser / réparer" : "Maintenance — état du parc"}
        sub={mode === "revisions" ? `${alerts.length} matériel(s) nécessitant une intervention` : "Réparations et révisions préventives du parc."}
        action={mode === "revisions" && alerts.length > 0 && (
          <button onClick={() => printFicheReparation(products.filter((p) => p.maintStatus === "reparation"), whName)} className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"><FileText size={16} /> Fiche de réparation (PDF)</button>
        )} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un matériel (nom, n° parc, catégorie…)" className={`${inputCls} pl-9`} />
        </div>
      </div>

      {mode === "revisions" && alerts.length === 0 ? (
        <Empty icon={Check} msg="Aucun matériel à réviser ou réparer. Tout est à jour." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Matériel</th>
                <th className="px-4 py-3 font-medium">État</th>
                <th className="px-4 py-3 font-medium">Révision préventive</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((p) => {
                const due = revisionDue(p);
                const inRepair = p.maintStatus === "reparation";
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{p.name}</div>
                      <div className="plex-mono text-[11px] text-slate-400">{p.numParc || p.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      {inRepair
                        ? <div><span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20"><Wrench size={12} /> En réparation</span>{p.motifMaint && <div className="mt-1 text-[11px] text-slate-500">Motif : {p.motifMaint}</div>}</div>
                        : <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Check size={12} /> En service</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{revisionLabel(p)}</span>
                        {due && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-600/20"><AlertTriangle size={11} /> À réviser</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button onClick={() => toggleRepair(p)} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">{inRepair ? "Remettre en service" : "Mettre en réparation"}</button>
                        <button onClick={() => openPlan(p)} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50">{p.revision ? "Modifier révision" : "Planifier révision"}</button>
                        {p.revision && <button onClick={() => markRevised(p)} className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-100">Marquer révisé</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!planFor} onClose={() => setPlanFor(null)} title="Planifier une révision préventive">
        {planFor && (
          <>
            <p className="mb-3 text-sm text-slate-500">{planFor.name}</p>
            <div className="space-y-3">
              <Field label="Fréquence basée sur">
                <select value={pf.mode} onChange={(e) => setPf((s) => ({ ...s, mode: e.target.value }))} className={inputCls}>
                  <option value="temps">Le temps (mois)</option>
                  <option value="usages">Le nombre de locations</option>
                </select>
              </Field>
              <Field label={pf.mode === "temps" ? "Tous les … mois" : "Toutes les … locations"}>
                <input type="number" min="1" value={pf.every} onChange={(e) => setPf((s) => ({ ...s, every: e.target.value }))} className={inputCls} />
              </Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => setPlanFor(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
              <button disabled={!pf.every || Number(pf.every) < 1} onClick={savePlan} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Enregistrer</button>
            </div>
          </>
        )}
      </Modal>

      {/* modal mise en réparation (motif) */}
      <Modal open={!!repairFor} onClose={() => setRepairFor(null)} title={repairFor ? `Mettre en réparation — ${repairFor.name}` : ""}>
        <div className="space-y-3">
          <p className="text-sm text-slate-500">Indiquez le motif de la réparation : quoi réparer, où se situe le problème…</p>
          <Field label="Motif de la réparation">
            <textarea autoFocus value={repairMotif} onChange={(e) => setRepairMotif(e.target.value)} rows={3} className={inputCls} placeholder="Ex : Roue avant gauche voilée, frein à revoir…" />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setRepairFor(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button onClick={confirmRepair} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"><Wrench size={15} /> Mettre en réparation</button>
        </div>
      </Modal>
    </div>
  );
}

/* ================== Vue magasinier (logistique consolidée) ================== */
function Magasinier({ notify }) {
  const [products, setProducts] = useState([]);
  const [patients, setPatients] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [typeFilter, setTypeFilter] = useState("");
  const [whFilter, setWhFilter] = useState("");
  const [q, setQ] = useState("");
  const [sortDir, setSortDir] = useState("asc");
  const [scanOpen, setScanOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [prods, pats, whs, res, trf] = await Promise.all([
          db.listProduits(), db.listTiers("patients"), db.listEntrepots(), db.listReservations(), db.listTransferts(),
        ]);
        setProducts(prods); setPatients(pats); setWarehouses(whs); setReservations(res); setTransfers(trf);
      } catch (e) {
        if (notify) notify("Erreur de connexion à la base : " + e.message);
      }
    })();
  }, []);

  const productName = (id) => products.find((p) => p.id === id)?.name || id;
  const patientName = (id) => patients.find((p) => p.id === id)?.name || id;
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id;
  const store = { products, patients, warehouses, reservations, transfers };
  const parc = (pid) => products.find((p) => p.id === pid)?.numParc || "—";

  const moves = [];
  store.transfers.filter((t) => !t.archived).forEach((t) =>
    moves.push({ type: "Transfert", product: t.product, fromWh: t.from, from: whName(t.from), to: whName(t.to), date: t.date }));
  store.reservations.filter((r) => !r.archived && !r.brouillon).forEach((r) => {
    moves.push({ type: "Livraison", product: r.product, fromWh: r.warehouse, from: whName(r.warehouse), to: patientName(r.patient), date: r.start });
    moves.push({ type: "Retour", product: r.product, fromWh: null, from: patientName(r.patient), to: whName(r.returnWh || r.warehouse), date: r.end });
  });
  let list = moves.sort((a, b) => sortDir === "asc" ? (a.date || "").localeCompare(b.date || "") : (b.date || "").localeCompare(a.date || ""));
  if (typeFilter) list = list.filter((m) => m.type === typeFilter);
  if (whFilter) list = list.filter((m) => m.fromWh === whFilter);
  const tq = q.trim().toLowerCase();
  if (tq) list = list.filter((m) => [productName(m.product), parc(m.product), m.from, m.to].filter(Boolean).join(" ").toLowerCase().includes(tq));

  const TYPE = {
    Transfert: "bg-violet-50 text-violet-700 ring-violet-600/20",
    Livraison: "bg-sky-50 text-sky-700 ring-sky-600/20",
    Retour: "bg-amber-50 text-amber-700 ring-amber-600/20",
  };

  return (
    <div>
      <PageTitle title="Vue magasinier" sub="Tous les mouvements de matériel à préparer : transferts entre entrepôts, livraisons chez les clients, retours." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (matériel, n° parc, lieu…)" className={`${inputCls} pl-9`} />
        </div>
        <button onClick={() => setScanOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><ScanLine size={16} className="text-teal-600" /> Scanner</button>
        <Filter size={15} className="text-slate-400" />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">Tous les types</option>
          <option value="Transfert">Transferts</option>
          <option value="Livraison">Livraisons</option>
          <option value="Retour">Retours</option>
        </select>
        <select value={whFilter} onChange={(e) => setWhFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">Tout entrepôt de départ</option>
          {store.warehouses.filter((w) => !w.archived && !w.brouillon).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <select value={sortDir} onChange={(e) => setSortDir(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="asc">Date ↑ (plus ancienne)</option>
          <option value="desc">Date ↓ (plus récente)</option>
        </select>
        {q && <button onClick={() => setQ("")} className="text-xs text-slate-400 underline hover:text-slate-600">effacer</button>}
      </div>
      <CameraScanner open={scanOpen} onClose={() => setScanOpen(false)} title="Scanner un matériel"
        onResult={(code) => {
          setScanOpen(false);
          const p = matchProduit(products, code);
          if (!p) { notify("Aucun matériel ne correspond à ce code."); return; }
          setQ(p.numParc || p.name);
          notify(`Mouvements de ${p.name} affichés.`);
        }} />

      {list.length === 0 ? (
        <Empty icon={Truck} msg="Aucun mouvement à préparer." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">N° parc</th>
                <th className="px-4 py-3 font-medium">Matériel</th>
                <th className="px-4 py-3 font-medium">De → à</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((m, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtFR(m.date)}</td>
                  <td className="px-4 py-3"><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TYPE[m.type]}`}>{m.type}</span></td>
                  <td className="plex-mono px-4 py-3 text-slate-500">{parc(m.product)}</td>
                  <td className="px-4 py-3 font-medium text-slate-700">{productName(m.product)}</td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="inline-flex items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs">{m.from}</span>
                      <ArrowRight size={13} className="text-slate-400" />
                      <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{m.to}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ================== Statistiques ================== */
function Stats({ notify }) {
  const [allProducts, setAllProducts] = useState([]);
  const [reservations, setReservations] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const [prods, res] = await Promise.all([db.listProduits(), db.listReservations()]);
        setAllProducts(prods); setReservations(res);
      } catch (e) {
        if (notify) notify("Erreur de connexion à la base : " + e.message);
      }
    })();
  }, []);

  const products = allProducts.filter((p) => !p.archived);
  const usage = (pid) => reservations.filter((r) => r.product === pid).length;
  const eur = (n) => `${(n || 0).toLocaleString("fr-FR")} €`;

  const totalValue = products.reduce((a, p) => a + (Number(p.prix) || 0), 0);
  const outNow = products.filter((p) => reservations.some((r) => r.product === p.id && !r.archived && r.start <= TODAY && TODAY <= r.end)).length;
  const resTotal = reservations.length;
  const ranked = products.map((p) => ({ p, u: usage(p.id) })).sort((a, b) => b.u - a.u);
  const maxU = Math.max(1, ...ranked.map((r) => r.u));
  const byCat = {};
  products.forEach((p) => { byCat[p.category] = (byCat[p.category] || 0) + (Number(p.prix) || 0); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  const KPI = ({ label, value, sub }) => (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-slate-800">{value}</div>
      {sub && <div className="text-xs text-slate-400">{sub}</div>}
    </div>
  );

  return (
    <div>
      <PageTitle title="Statistiques — vue d'ensemble" sub="Aide au pilotage et au renouvellement du parc." />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KPI label="Matériels au parc" value={products.length} />
        <KPI label="Valeur du parc" value={eur(totalValue)} sub="Somme des prix d'achat" />
        <KPI label="Réservations (total)" value={resTotal} />
        <KPI label="En location aujourd'hui" value={`${outNow} / ${products.length}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-800">Matériels les plus sollicités</h3>
          <div className="space-y-3">
            {ranked.slice(0, 6).map(({ p, u }) => (
              <div key={p.id}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-slate-700">{p.name}</span>
                  <span className="plex-mono text-xs text-slate-400">{u} résa.</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-teal-600" style={{ width: `${(u / maxU) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-800">Valeur du parc par catégorie</h3>
          <div className="space-y-2 text-sm">
            {cats.map(([c, v]) => (
              <div key={c} className="flex items-center justify-between border-b border-slate-50 pb-2 last:border-0">
                <span className="text-slate-600">{c}</span>
                <span className="font-medium text-slate-800">{eur(v)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-1 text-sm font-semibold text-slate-800">Aide au renouvellement</h3>
        <p className="mb-4 text-xs text-slate-400">Les matériels les plus sollicités (usure la plus rapide) sont les premiers candidats au renouvellement.</p>
        <div className="overflow-x-auto rounded-lg border border-slate-100">
          <table className="w-full min-w-[600px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
              <tr><th className="px-4 py-2.5 font-medium">Matériel</th><th className="px-4 py-2.5 font-medium">Locations</th><th className="px-4 py-2.5 font-medium">Prix d'achat</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranked.slice(0, 5).map(({ p, u }) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-700">{p.name}</td>
                  <td className="px-4 py-2.5 text-slate-500">{u}</td>
                  <td className="px-4 py-2.5 text-slate-500">{p.prix ? eur(Number(p.prix)) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ================== Gestion des accès (côté entreprise) ================== */
function GestionAcces({ store, setStore, notify, etbId }) {
  const accesses = store.accesses.filter((a) => a.establishmentId === etbId && !a.archived);
  const genCode = (name, fb) => (name.split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 3).toUpperCase() || fb) + "-" + Math.floor(1000 + Math.random() * 8999);
  const blank = { label: "", identifiant: "", mode: "full", sections: SECTIONS.map((s) => s.id), singleDevice: true };
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [af, setAf] = useState(blank);
  const openNew = () => { setEditing(null); setAf(blank); setOpen(true); };
  const openEdit = (a) => { setEditing(a); setAf({ label: a.label, identifiant: a.identifiant, mode: a.sections.length === SECTIONS.length ? "full" : "custom", sections: a.sections, singleDevice: a.singleDevice }); setOpen(true); };
  const save = () => {
    const sections = af.mode === "full" ? SECTIONS.map((s) => s.id) : af.sections;
    const ident = af.identifiant.trim().toLowerCase();
    if (editing) {
      setStore((s) => ({ ...s, accesses: s.accesses.map((a) => a.id === editing.id ? { ...a, label: af.label, identifiant: ident, sections, singleDevice: af.singleDevice } : a) }));
      notify("Accès modifié.");
    } else {
      const code = genCode(af.label, "ACC");
      setStore((s) => ({ ...s, accesses: [{ id: newId("ACC"), establishmentId: etbId, label: af.label, identifiant: ident, code, sections, singleDevice: af.singleDevice, activeDevice: null, archived: false }, ...s.accesses] }));
      notify(`Accès créé — code ${code}.`);
    }
    setOpen(false);
  };
  const archive = (id) => { setStore((s) => ({ ...s, accesses: s.accesses.map((a) => a.id === id ? { ...a, archived: true } : a) })); notify("Accès archivé."); };
  const release = (id) => { setStore((s) => ({ ...s, accesses: s.accesses.map((a) => a.id === id ? { ...a, activeDevice: null } : a) })); notify("Appareil libéré."); };

  return (
    <div>
      <PageTitle title="Accès de l'établissement" sub="Gérez vous-même les droits des accès de votre structure."
        action={<button onClick={openNew} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Plus size={16} /> Créer un accès</button>} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {accesses.map((a) => (
          <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-500"><KeyRound size={16} /></div>
                <div>
                  <div className="font-medium text-slate-800">{a.label}</div>
                  <div className="plex-mono text-xs text-slate-400">{a.identifiant} · {a.code}</div>
                </div>
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(a)} title="Modifier les droits" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={15} /></button>
                <button onClick={() => archive(a.id)} title="Archiver" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Archive size={15} /></button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
              {a.sections.length === SECTIONS.length ? (
                <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 ring-1 ring-inset ring-teal-600/20">Accès complet</span>
              ) : SECTIONS.map((s) => (
                <span key={s.id} className={`rounded-full px-2 py-0.5 text-[11px] ${a.sections.includes(s.id) ? "bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-600/20" : "bg-slate-50 text-slate-300 line-through"}`}>{s.label}</span>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              {a.singleDevice
                ? <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 ring-1 ring-inset ring-violet-600/20"><Smartphone size={12} /> 1 seul appareil</span>
                : <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 text-xs text-slate-400 ring-1 ring-inset ring-slate-300/40"><Smartphone size={12} /> Multi-appareils</span>}
              {a.singleDevice && a.activeDevice && (
                <span className="inline-flex items-center gap-2 text-xs text-slate-500"><span className="plex-mono text-slate-700">{a.activeDevice}</span><button onClick={() => release(a.id)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-50"><Unlock size={12} /> Libérer</button></span>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Modifier l'accès" : "Créer un accès"}>
        <div className="space-y-4">
          <Field label="Nom de l'accès"><input value={af.label} onChange={(e) => setAf((s) => ({ ...s, label: e.target.value }))} className={inputCls} placeholder="Ex : Accueil" /></Field>
          <Field label="Identifiant de connexion" hint={editing ? `Code : ${editing.code} (généré)` : "Le code sera généré automatiquement."}>
            <input value={af.identifiant} onChange={(e) => setAf((s) => ({ ...s, identifiant: e.target.value }))} className={`${inputCls} plex-mono`} placeholder="ex : accueil" />
          </Field>
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Droits d'accès</span>
            <div className="grid grid-cols-2 gap-2">
              {[["full", "Accès complet"], ["custom", "Accès personnalisé"]].map(([v, l]) => (
                <button key={v} onClick={() => setAf((s) => ({ ...s, mode: v }))} className={`rounded-lg border px-3 py-2.5 text-sm font-medium ${af.mode === v ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</button>
              ))}
            </div>
          </div>
          {af.mode === "custom" && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-50 p-3">
              {SECTIONS.map((s) => {
                const on = af.sections.includes(s.id);
                return (
                  <button key={s.id} onClick={() => setAf((st) => ({ ...st, sections: on ? st.sections.filter((x) => x !== s.id) : [...st.sections, s.id] }))} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-white">
                    <span className={`grid h-4 w-4 place-items-center rounded border ${on ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300"}`}>{on && <Check size={12} />}</span>
                    {s.label}
                  </button>
                );
              })}
            </div>
          )}
          <button onClick={() => setAf((s) => ({ ...s, singleDevice: !s.singleDevice }))} className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-3 text-left hover:bg-slate-50">
            <span className="flex items-center gap-2.5"><Smartphone size={16} className="text-slate-400" /><span className="text-sm font-medium text-slate-700">Limiter à un seul appareil</span></span>
            <span className={`flex h-5 w-9 shrink-0 items-center rounded-full px-0.5 transition ${af.singleDevice ? "justify-end bg-teal-600" : "justify-start bg-slate-300"}`}><span className="h-4 w-4 rounded-full bg-white" /></span>
          </button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!af.label.trim() || !af.identifiant.trim() || (af.mode === "custom" && af.sections.length === 0)} onClick={save} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{editing ? "Enregistrer" : "Créer l'accès"}</button>
        </div>
      </Modal>
    </div>
  );
}

/* ================== Mon abonnement (côté client) ================== */
function MonAbonnement({ notify, establishmentName, onChanged }) {
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(1);

  // zone sensible : résiliation / suppression
  const [busy, setBusy] = useState(false);
  const [resilOpen, setResilOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delStep, setDelStep] = useState(1);
  const [delText, setDelText] = useState("");

  const reload = async () => {
    setLoading(true);
    try {
      const a = await db.getMyAbonnement();
      setSub(a);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const doResilier = async () => {
    setBusy(true);
    try { await db.resilierMonAbonnement(); notify("Abonnement résilié."); setResilOpen(false); await reload(); onChanged && onChanged(); }
    catch (e) { notify("Erreur : " + e.message); }
    setBusy(false);
  };
  const doReactiver = async () => {
    setBusy(true);
    try { await db.reactiverMonAbonnement(); notify("Abonnement réactivé."); await reload(); onChanged && onChanged(); }
    catch (e) { notify("Erreur : " + e.message); }
    setBusy(false);
  };
  const doDelete = async () => {
    setBusy(true);
    try { await db.supprimerMonCompte(); /* la session se ferme : retour à l'écran de connexion */ }
    catch (e) { notify("Erreur : " + e.message); setBusy(false); }
  };

  if (loading || !sub) {
    return <div><PageTitle title="Mon abonnement" sub="Chargement…" /></div>;
  }

  const st = SUB_STATUS[sub.statut] || SUB_STATUS.actif;
  const nb = sub.nbAcces || 1;

  const openChange = () => { setChoice(nb); setOpen(true); };
  const saveChange = async () => {
    try {
      await db.setNbAcces(choice);
      await reload();
      notify("Nombre d'accès mis à jour.");
    } catch (e) { notify("Erreur : " + e.message); return; }
    setOpen(false);
  };

  return (
    <div>
      <PageTitle title="Mon abonnement" sub="Votre offre MedPark, son statut et votre facturation." />

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <div className="grid h-14 w-14 place-items-center rounded-xl bg-teal-50 text-teal-700"><CreditCard size={26} /></div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-slate-800">{nb} accès</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${st.cls}`}>{st.label}</span>
              </div>
              <div className="text-sm text-slate-400">{nb} × {euros(PRIX_PAR_ACCES_MOIS)} par mois</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-semibold text-slate-800">{euros(mensuel(nb))}<span className="text-sm font-normal text-slate-400"> / mois</span></div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 text-sm sm:grid-cols-2">
          {sub.statut === "essai" ? (
            <>
              <div className="flex items-center gap-2 text-emerald-700"><Calendar size={15} className="text-emerald-500" /> Essai gratuit jusqu'au <span className="font-medium">{sub.essaiFin ? fmtFR(sub.essaiFin) : "—"}</span></div>
              <div className="flex items-center gap-2 text-slate-500"><CreditCard size={15} className="text-slate-400" /> 1<sup>er</sup> paiement : <span className="font-medium text-slate-700">{euros(premierPaiement(nb))}</span> <span className="text-xs text-slate-400">(licence {euros(LICENCE_UNIQUE)} + 1 mois)</span></div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 sm:col-span-2"><CreditCard size={15} className="text-slate-400" /> Facturation : <span className="font-medium text-slate-700">{euros(mensuel(nb))} / mois</span></div>
          )}
        </div>

        <div className="mt-5 border-t border-slate-100 pt-5">
          <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">Pour toute modification de votre abonnement (nombre d'accès, suspension, résiliation) ou pour une question de facturation, contactez MedPark : c'est votre interlocuteur qui met à jour votre offre.</p>
        </div>
      </div>

    </div>
  );
}

/* ================== Transport ================== */
function Transport({ notify, archived }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ product: "", from: "", to: "", date: "" });
  const [fromFilter, setFromFilter] = useState("");
  const [sortDir, setSortDir] = useState("asc");

  const [products, setProducts] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [etbId, setEtbId] = useState(null);

  // Charge produits, lieux, réservations et transferts depuis la base.
  const reload = async () => {
    try {
      const [prods, whs, res, trf, eid] = await Promise.all([
        db.listProduits(), db.listEntrepots(), db.listReservations(), db.listTransferts(), db.getEtablissementId(),
      ]);
      setProducts(prods); setWarehouses(whs); setReservations(res); setTransfers(trf); setEtbId(eid);
    } catch (e) {
      notify("Erreur de connexion à la base : " + e.message);
    }
  };
  useEffect(() => { reload(); }, []);

  const productName = (id) => products.find((p) => p.id === id)?.name || id;
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || id;
  const store = { products, warehouses, reservations, transfers };

  const submit = async () => {
    try {
      await db.createTransfert(f, etbId);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify("Transfert planifié.");
    setOpen(false); setF({ product: "", from: "", to: "", date: "" });
  };
  const complete = async (t) => {
    try {
      await db.setTransfertArchived(t.id, true);
      await db.setProduitEntrepot(t.product, t.to);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify("Transfert effectué — stock mis à jour.");
  };
  const restore = async (t) => {
    try {
      await db.setTransfertArchived(t.id, false);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify("Transfert désarchivé — de nouveau planifié.");
  };

  // One suggestion per product: only the NEXT reservation in time that needs a move.
  // Later reservations stay hidden until the current one is dealt with / ends.
  const suggestions = useMemo(() => {
    if (archived) return [];
    const earliestByProduct = {};
    reservations.filter((r) => !r.archived && !r.brouillon && r.start).forEach((r) => {
      const cur = earliestByProduct[r.product];
      if (!cur || r.start < cur.start) earliestByProduct[r.product] = r;
    });
    const out = [];
    Object.values(earliestByProduct).forEach((r) => {
      const prod = products.find((p) => p.id === r.product);
      if (!prod || prod.archived) return;
      if (prod.warehouse === r.warehouse) return;
      const already = transfers.find((t) => !t.archived && t.product === r.product && t.to === r.warehouse);
      if (already) return;
      out.push({ product: r.product, from: prod.warehouse, to: r.warehouse, before: r.start });
    });
    return out.sort((a, b) => a.before.localeCompare(b.before));
  }, [archived, reservations, products, transfers]);

  const planSuggested = async (sug) => {
    try {
      await db.createTransfert({ product: sug.product, from: sug.from, to: sug.to, date: dayBefore(sug.before) }, etbId);
      await reload();
    } catch (e) { notify("Erreur : " + e.message); return; }
    notify(`Transfert planifié pour le ${fmtFR(dayBefore(sug.before))}.`);
  };

  const visibleSuggestions = fromFilter ? suggestions.filter((s) => s.from === fromFilter) : suggestions;
  const rows = transfers.filter((t) => t.archived === archived && (!fromFilter || t.from === fromFilter))
    .sort((a, b) => sortDir === "asc" ? (a.date || "").localeCompare(b.date || "") : (b.date || "").localeCompare(a.date || ""));

  return (
    <div>
      <PageTitle title={archived ? "Transferts terminés" : "Transferts en cours / à venir"}
        sub="Déplacements de matériel entre entrepôts — connecté au stock et à l'agenda."
        action={!archived && <button onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Plus size={16} /> Planifier un transfert</button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Filter size={15} className="text-slate-400" />
        <span className="text-sm text-slate-500">Entrepôt de départ :</span>
        <select value={fromFilter} onChange={(e) => setFromFilter(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">Tous</option>
          {store.warehouses.filter((w) => !w.archived).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
        <span className="text-sm text-slate-500">Tri :</span>
        <select value={sortDir} onChange={(e) => setSortDir(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="asc">Date ↑ (plus ancienne)</option>
          <option value="desc">Date ↓ (plus récente)</option>
        </select>
        {fromFilter && <button onClick={() => setFromFilter("")} className="text-xs text-slate-400 underline hover:text-slate-600">réinitialiser</button>}
      </div>

      {!archived && visibleSuggestions.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-amber-800"><Truck size={15} /> Transferts à prévoir ({visibleSuggestions.length})</div>
          <p className="mb-3 text-xs text-amber-700">Le prochain déplacement nécessaire par matériel s'affiche ici. Le suivant apparaîtra une fois celui-ci traité.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleSuggestions.map((sug, i) => (
              <div key={i} className="rounded-lg border border-dashed border-amber-300 bg-white p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-800"><Truck size={15} className="text-amber-500" />{productName(sug.product)}</div>
                <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
                  <span className="rounded-md bg-slate-100 px-2 py-1">{whName(sug.from)}</span>
                  <ArrowRight size={13} className="text-slate-400" />
                  <span className="rounded-md bg-teal-50 px-2 py-1 text-teal-800">{whName(sug.to)}</span>
                </div>
                <div className="mb-3 text-xs font-medium text-amber-700">À déplacer avant le {fmtFR(sug.before)}</div>
                <button onClick={() => planSuggested(sug)} className="w-full rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700">Planifier ce transfert</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {rows.length === 0 ? <Empty icon={Truck} msg={archived ? "Aucun transfert terminé." : "Aucun transfert planifié."} /> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((t) => (
            <div key={t.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <span className="plex-mono text-[11px] text-slate-400">{t.id}</span>
                <Status s={trStatus(t)} />
              </div>
              <div className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Truck size={16} className="text-violet-500" />{productName(t.product)}</div>
              <div className="mb-3 flex items-center gap-2 text-sm text-slate-600">
                <span className="rounded-md bg-slate-100 px-2 py-1 text-xs">{whName(t.from)}</span>
                <ArrowRight size={14} className="text-slate-400" />
                <span className="rounded-md bg-teal-50 px-2 py-1 text-xs text-teal-800">{whName(t.to)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="flex items-center gap-1.5"><Calendar size={13} className="text-slate-400" />{fmtFR(t.date)}</span>
                {!archived && <button onClick={() => complete(t)} className="rounded-md px-2 py-1 font-medium text-teal-700 hover:bg-teal-50">Marquer effectué</button>}
                {archived && <button onClick={() => restore(t)} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"><RotateCcw size={13} /> Désarchiver</button>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Planifier un transfert">
        <div className="space-y-3">
          <Field label="Produit">
            <select value={f.product} onChange={(e) => setF((s) => ({ ...s, product: e.target.value }))} className={inputCls}>
              <option value="">Sélectionner…</option>
              {store.products.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name} (actuellement {whName(p.warehouse)})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Entrepôt de départ">
              <select value={f.from} onChange={(e) => setF((s) => ({ ...s, from: e.target.value }))} className={inputCls}>
                <option value="">…</option>{store.warehouses.filter((w) => !w.archived).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
            <Field label="Entrepôt d'arrivée">
              <select value={f.to} onChange={(e) => setF((s) => ({ ...s, to: e.target.value }))} className={inputCls}>
                <option value="">…</option>{store.warehouses.filter((w) => !w.archived).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Date prévue"><input type="date" value={f.date} onChange={(e) => setF((s) => ({ ...s, date: e.target.value }))} className={inputCls} /></Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!f.product || !f.from || !f.to || !f.date || f.from === f.to} onClick={submit} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Planifier</button>
        </div>
      </Modal>
    </div>
  );
}

/* ================================================================== *
 *  ADMIN APP
 * ================================================================== */
function AdminApp({ onLogout }) {
  const [etbs, setEtbs] = useState([]);
  const [demandes, setDemandes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("entreprises");   // entreprises | demandes
  const [showArch, setShowArch] = useState(false);   // demandes : afficher les archivées
  const [sel, setSel] = useState(null);
  const [acces, setAcces] = useState([]);
  const [toast, setToast] = useState(null);
  const notify = (m) => { setToast(m); setTimeout(() => setToast(null), 3200); };

  // suppression d'une entreprise
  const [delOpen, setDelOpen] = useState(false);
  const [delText, setDelText] = useState("");
  const [busy, setBusy] = useState(false);

  // création d'une entreprise (par l'admin)
  const emptyCreate = { companyName: "", email: "", password: "", nbAcces: 1, codeGestionnaire: "", tarifAnnuel: "", renouvellement: "" };
  const [createOpen, setCreateOpen] = useState(false);
  const [cf, setCf] = useState(emptyCreate);
  const setC = (k, v) => setCf((s) => ({ ...s, [k]: v }));

  // édition du paiement annuel d'une entreprise
  const [payOpen, setPayOpen] = useState(false);
  const [pf, setPf] = useState({ tarifAnnuel: "", renouvellement: "" });

  const reload = async () => {
    setLoading(true);
    try {
      const [es, ds] = await Promise.all([db.listEtablissementsAdmin(), db.listDemandes().catch(() => [])]);
      setEtbs(es); setDemandes(ds);
    } catch (e) { notify("Erreur de connexion à la base : " + e.message); }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const openEtb = async (e) => {
    setSel(e);
    try { setAcces(await db.listAccesForEtb(e.id)); } catch (err) { setAcces([]); }
  };

  const changeStatut = async (statut) => {
    try {
      await db.setEtbStatut(sel.id, statut);
      const fresh = await db.listEtablissementsAdmin();
      setEtbs(fresh);
      setSel(fresh.find((e) => e.id === sel.id) || { ...sel, statut });
      notify(statut === "suspendu" ? "Entreprise suspendue." : "Entreprise réactivée.");
    } catch (e) { notify("Erreur : " + e.message); }
  };

  const deleteEtb = async () => {
    setBusy(true);
    try {
      await db.supprimerEtablissementAdmin(sel.id);
      const fresh = await db.listEtablissementsAdmin();
      setEtbs(fresh);
      setDelOpen(false); setDelText(""); setSel(null);
      notify("Entreprise supprimée définitivement.");
    } catch (e) { notify("Erreur : " + e.message); }
    setBusy(false);
  };

  const openCreate = (d) => {
    setCf(d ? { ...emptyCreate, companyName: d.entreprise || "", email: d.email || "", nbAcces: d.nbAcces || 1, password: d.mdpSouhaite || "", codeGestionnaire: d.codeGest || "" } : emptyCreate);
    setCreateOpen(true);
  };
  const submitCreate = async () => {
    if (!cf.companyName.trim() || !cf.email.trim() || cf.password.length < 8 || !cf.codeGestionnaire.trim()) {
      notify("Renseignez le nom, un email, un mot de passe (8 car. min) et le code gestionnaire."); return;
    }
    setBusy(true);
    try {
      await db.adminCreerEntreprise({
        companyName: cf.companyName.trim(), email: cf.email.trim(), password: cf.password,
        nbAcces: Number(cf.nbAcces) || 1, codeGestionnaire: cf.codeGestionnaire.trim(),
        tarifAnnuel: cf.tarifAnnuel, renouvellement: cf.renouvellement || null,
      });
      setEtbs(await db.listEtablissementsAdmin());
      setCreateOpen(false); setCf(emptyCreate);
      notify("Entreprise créée. Communiquez au client : email, mot de passe et code gestionnaire.");
    } catch (e) { notify("Erreur : " + (e.message || "")); }
    setBusy(false);
  };

  const traiterDemande = async (d, statut) => {
    try {
      await db.setDemandeStatut(d.id, statut);
      setDemandes(await db.listDemandes());
      notify(statut === "traitee" ? "Demande marquée traitée." : statut === "refusee" ? "Demande refusée." : statut === "archivee" ? "Demande archivée." : "Demande remise dans la liste.");
    } catch (e) { notify("Erreur : " + e.message); }
  };
  const supprimerDemande = async (d) => {
    if (!window.confirm("Supprimer définitivement cette demande de « " + (d.entreprise || "sans nom") + " » ? Cette action est irréversible.")) return;
    try { await db.deleteDemande(d.id); setDemandes(await db.listDemandes()); notify("Demande supprimée définitivement."); }
    catch (e) { notify("Erreur : " + e.message); }
  };

  const openPay = () => { setPf({ tarifAnnuel: sel.tarifAnnuel != null ? String(sel.tarifAnnuel) : "", renouvellement: sel.renouvellement || "" }); setPayOpen(true); };
  const submitPay = async () => {
    try {
      await db.setEtbPaiement(sel.id, pf.tarifAnnuel, pf.renouvellement || null);
      const fresh = await db.listEtablissementsAdmin();
      setEtbs(fresh); setSel(fresh.find((e) => e.id === sel.id) || sel);
      setPayOpen(false); notify("Paiement annuel mis à jour.");
    } catch (e) { notify("Erreur : " + e.message); }
  };

  const active = etbs.filter((e) => !e.archived);
  const nouvelles = demandes.filter((d) => d.statut === "nouvelle").length;
  const archivees = demandes.filter((d) => d.statut === "archivee");
  const demandesVisibles = demandes.filter((d) => (showArch ? d.statut === "archivee" : d.statut !== "archivee"));
  const demStatut = { nouvelle: { label: "Nouvelle", cls: "bg-amber-50 text-amber-700 ring-amber-600/20" }, traitee: { label: "Traitée", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" }, refusee: { label: "Refusée", cls: "bg-slate-100 text-slate-500 ring-slate-400/20" }, archivee: { label: "Archivée", cls: "bg-slate-100 text-slate-500 ring-slate-400/20" } };

  return (
    <div className="min-h-full w-full bg-slate-100">
      <div className="border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-4">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-white/10"><Shield size={18} /></div>
          <div>
            <div className="text-sm font-semibold">Administration MedPark</div>
            <div className="text-[11px] text-slate-400">Entreprises, demandes &amp; abonnements</div>
          </div>
          {onLogout && (
            <button onClick={onLogout} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-white/10"><LogOut size={15} /> Se déconnecter</button>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-6 py-8">
        {!sel ? (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex rounded-lg bg-slate-200/70 p-0.5 text-sm font-medium">
                <button onClick={() => setView("entreprises")} className={`rounded-md px-3 py-1.5 ${view === "entreprises" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Entreprises ({active.length})</button>
                <button onClick={() => setView("demandes")} className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 ${view === "demandes" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Demandes{nouvelles > 0 && <span className="grid h-5 min-w-[20px] place-items-center rounded-full bg-amber-500 px-1 text-[11px] font-semibold text-white">{nouvelles}</span>}</button>
              </div>
              <button onClick={() => openCreate(null)} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><UserPlus size={16} /> Créer une entreprise</button>
            </div>

            {view === "entreprises" ? (
              loading ? null : active.length === 0 ? (
                <Empty icon={Building2} msg="Aucune entreprise pour l'instant. Créez-en une avec « Créer une entreprise »." />
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {active.map((e) => {
                    const st = SUB_STATUS[e.statut] || SUB_STATUS.actif;
                    return (
                      <button key={e.id} onClick={() => openEtb(e)} className="group rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-slate-300 hover:shadow-md">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center gap-3">
                            <div className="grid h-10 w-10 place-items-center rounded-lg bg-slate-100 text-slate-500"><Building2 size={18} /></div>
                            <div>
                              <div className="font-semibold text-slate-800">{e.nom}</div>
                              <div className="plex-mono text-xs text-slate-400">{e.code}</div>
                            </div>
                          </div>
                          <ChevronRight size={18} className="text-slate-300 group-hover:text-slate-500" />
                        </div>
                        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${st.cls}`}>{st.label}</span>
                          <span className="text-slate-500">{e.nbAcces} accès</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-medium text-slate-700">{e.tarifAnnuel != null ? euros(e.tarifAnnuel) + " / an" : "tarif à définir"}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )
            ) : (
              loading ? null : demandes.length === 0 ? (
                <Empty icon={Inbox} msg="Aucune demande d'accès pour l'instant." />
              ) : (
                <div className="mp-list space-y-3">
                  {(archivees.length > 0 || showArch) && (
                    <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      <span>{showArch ? `${archivees.length} demande(s) archivée(s)` : `${demandesVisibles.length} demande(s) active(s)`}</span>
                      <button onClick={() => setShowArch(!showArch)} className="font-medium text-slate-600 hover:text-slate-800">
                        {showArch ? "← Revenir aux demandes actives" : `Voir les archivées (${archivees.length})`}
                      </button>
                    </div>
                  )}
                  {demandesVisibles.length === 0 ? (
                    <Empty icon={Inbox} msg={showArch ? "Aucune demande archivée." : "Aucune demande active."} />
                  ) : demandesVisibles.map((d) => {
                    const ds = demStatut[d.statut] || demStatut.nouvelle;
                    return (
                      <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800">{d.entreprise || "(sans nom)"}</span>
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${ds.cls}`}>{ds.label}</span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-400">Reçue le {d.createdAt ? fmtFR(String(d.createdAt).slice(0, 10)) : "—"}</div>
                          </div>
                          <span className="text-sm font-medium text-slate-600">{d.nbAcces ? d.nbAcces + " accès souhaité(s)" : ""}</span>
                        </div>
                        <div className="mt-3 grid grid-cols-1 gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
                          <div className="flex items-center gap-2"><CircleUser size={14} className="text-slate-400" /> {d.dirigeant || "—"}</div>
                          <div className="flex items-center gap-2"><Mail size={14} className="text-slate-400" /> {d.email ? <a href={`mailto:${d.email}`} className="text-teal-700 hover:underline">{d.email}</a> : "—"}</div>
                          <div className="flex items-center gap-2"><Phone size={14} className="text-slate-400" /> {d.telephone || "—"}</div>
                        </div>
                        {(d.mdpSouhaite || d.codeGest) && (
                          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 rounded-lg bg-teal-50/60 px-3 py-2 text-xs text-slate-600">
                            {d.mdpSouhaite && <span>Mot de passe souhaité : <span className="font-semibold text-slate-800">{d.mdpSouhaite}</span></span>}
                            {d.codeGest && <span>Code gestionnaire souhaité : <span className="font-semibold text-slate-800">{d.codeGest}</span></span>}
                          </div>
                        )}
                        {d.message && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{d.message}</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          <button onClick={() => openCreate(d)} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"><UserPlus size={14} /> Créer l'entreprise</button>
                          {d.statut !== "archivee" ? (
                            <>
                              {d.statut !== "traitee" && <button onClick={() => traiterDemande(d, "traitee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"><Check size={14} /> Marquer traitée</button>}
                              {d.statut !== "refusee" && <button onClick={() => traiterDemande(d, "refusee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-50"><X size={14} /> Refuser</button>}
                              <button onClick={() => traiterDemande(d, "archivee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-50"><Archive size={14} /> Archiver</button>
                            </>
                          ) : (
                            <button onClick={() => traiterDemande(d, "traitee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"><RotateCcw size={14} /> Désarchiver</button>
                          )}
                          <button onClick={() => supprimerDemande(d)} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50"><Trash2 size={14} /> Supprimer</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </>
        ) : (
          <>
            <button onClick={() => setSel(null)} className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700"><ChevronLeft size={16} /> Toutes les entreprises</button>

            <div className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-3">
                <div className="grid h-12 w-12 place-items-center rounded-lg bg-slate-900 text-white"><Building2 size={22} /></div>
                <div>
                  <h1 className="text-xl font-semibold text-slate-800">{sel.nom}</h1>
                  <div className="plex-mono text-xs text-slate-400">Identifiant : {sel.identifiant} · Code : {sel.code}</div>
                </div>
              </div>
            </div>

            {(() => {
              const st = SUB_STATUS[sel.statut] || SUB_STATUS.actif;
              return (
                <div className="mb-6">
                  <h2 className="mb-2 text-base font-semibold text-slate-800">Abonnement</h2>
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="grid h-11 w-11 place-items-center rounded-lg bg-teal-50 text-teal-700"><CreditCard size={20} /></div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800">{sel.nbAcces} accès</span>
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${st.cls}`}>{st.label}</span>
                          </div>
                          <div className="text-xs text-slate-400">Paiement annuel direct</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-semibold text-slate-800">{sel.tarifAnnuel != null ? euros(sel.tarifAnnuel) : "— €"}<span className="text-sm font-normal text-slate-400"> / an</span></div>
                        <div className="text-xs text-slate-400">Renouvellement : {sel.renouvellement ? fmtFR(sel.renouvellement) : "non défini"}</div>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                      <button onClick={openPay} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"><Pencil size={15} /> Tarif & renouvellement</button>
                      {sel.statut === "suspendu" ? (
                        <button onClick={() => changeStatut("actif")} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Check size={15} /> Réactiver le compte</button>
                      ) : (
                        <button onClick={() => changeStatut("suspendu")} className="inline-flex items-center gap-2 rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"><Shield size={15} /> Suspendre le compte</button>
                      )}
                    </div>
                    {sel.statut === "suspendu" && (
                      <p className="mt-2 text-xs text-amber-700">Compte suspendu : ses accès ne peuvent plus ouvrir le logiciel.</p>
                    )}
                  </div>
                </div>
              );
            })()}

            <h2 className="mb-2 text-base font-semibold text-slate-800">Accès créés ({acces.length} / {sel.nbAcces})</h2>
            {acces.length === 0 ? (
              <Empty icon={KeyRound} msg="Aucun accès créé par cette entreprise." />
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {acces.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 border-b border-slate-50 px-4 py-3 text-sm last:border-0">
                    <div className="flex items-center gap-3">
                      <div className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-500"><KeyRound size={15} /></div>
                      <span className="font-medium text-slate-700">{a.label}{a.gestionnaire && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">Gestionnaire</span>}</span>
                    </div>
                    <span className="plex-mono text-xs text-slate-400">Code : {a.code}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-8 rounded-xl border border-rose-200 bg-rose-50/40 p-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-800"><AlertTriangle size={16} /> Zone sensible</h3>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-700">Supprimer cette entreprise</p>
                  <p className="text-xs text-slate-500">Efface l'entreprise, tout son contenu et le(s) compte(s) de connexion rattaché(s). Irréversible.</p>
                </div>
                <button onClick={() => { setDelText(""); setDelOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"><Trash2 size={15} /> Supprimer l'entreprise</button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* modal création d'entreprise */}
      <Modal open={createOpen} onClose={() => !busy && setCreateOpen(false)} title="Créer une entreprise" wide>
        <div className="space-y-4">
          <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">Vous créez le compte de connexion de l'entreprise et son premier accès gestionnaire. Communiquez ensuite au client : l'email, le mot de passe et le code gestionnaire.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Nom de l'entreprise"><input value={cf.companyName} onChange={(e) => setC("companyName", e.target.value)} className={inputCls} placeholder="Loca Médical SARL" /></Field>
            <Field label="Nombre d'accès"><input type="number" min="1" value={cf.nbAcces} onChange={(e) => setC("nbAcces", e.target.value)} className={inputCls} /></Field>
            <Field label="Email de connexion"><input type="email" value={cf.email} onChange={(e) => setC("email", e.target.value)} className={inputCls} placeholder="contact@entreprise.fr" /></Field>
            <Field label="Mot de passe" hint="8 caractères minimum."><input value={cf.password} onChange={(e) => setC("password", e.target.value)} className={inputCls} placeholder="à communiquer au client" /></Field>
            <Field label="Code gestionnaire" hint="Le code du dirigeant pour gérer les accès."><input value={cf.codeGestionnaire} onChange={(e) => setC("codeGestionnaire", e.target.value)} className={`${inputCls} plex-mono tracking-widest`} placeholder="Ex : 4821" /></Field>
            <Field label="Tarif annuel (€)"><input type="number" min="0" value={cf.tarifAnnuel} onChange={(e) => setC("tarifAnnuel", e.target.value)} className={inputCls} placeholder="Ex : 1200" /></Field>
            <Field label="Date de renouvellement"><input type="date" value={cf.renouvellement} onChange={(e) => setC("renouvellement", e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
            <button disabled={busy} onClick={submitCreate} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40"><UserPlus size={15} /> {busy ? "Création…" : "Créer l'entreprise"}</button>
          </div>
        </div>
      </Modal>

      {/* modal tarif annuel / renouvellement */}
      {sel && (
        <Modal open={payOpen} onClose={() => setPayOpen(false)} title="Tarif annuel & renouvellement">
          <div className="space-y-4">
            <Field label="Tarif annuel (€)"><input type="number" min="0" autoFocus value={pf.tarifAnnuel} onChange={(e) => setPf((s) => ({ ...s, tarifAnnuel: e.target.value }))} className={inputCls} placeholder="Ex : 1200" /></Field>
            <Field label="Date de renouvellement"><input type="date" value={pf.renouvellement} onChange={(e) => setPf((s) => ({ ...s, renouvellement: e.target.value }))} className={inputCls} /></Field>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={() => setPayOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
            <button onClick={submitPay} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800">Enregistrer</button>
          </div>
        </Modal>
      )}

      {sel && (
        <Modal open={delOpen} onClose={() => !busy && setDelOpen(false)} title="Supprimer définitivement l'entreprise">
          <div className="space-y-4">
            <div className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">
              <p className="font-semibold">Cette action est irréversible.</p>
              <p className="mt-1">Vous allez effacer définitivement <span className="font-semibold">{sel.nom}</span> : tout son matériel, ses réservations, ses accès et son compte de connexion.</p>
            </div>
            <p className="text-sm text-slate-600">Pour confirmer, tapez le nom exact de l'entreprise :</p>
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-center text-sm font-semibold text-slate-800">{sel.nom}</p>
            <input autoFocus value={delText} onChange={(e) => setDelText(e.target.value)} className={inputCls} placeholder="Nom de l'entreprise" />
            <div className="flex justify-end gap-2">
              <button disabled={busy} onClick={() => setDelOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40">Annuler</button>
              <button disabled={busy || delText.trim() !== (sel.nom || "").trim()} onClick={deleteEtb} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-rose-700 disabled:opacity-40"><Trash2 size={15} /> {busy ? "Suppression…" : "Supprimer définitivement"}</button>
            </div>
          </div>
        </Modal>
      )}

      {toast && <div className="mp-toast fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

/* ================================================================== *
 *  LOGIN — two-step: establishment code, then personal access code
 * ================================================================== */
const WEB3FORMS_KEY = "3c7080cf-aa18-4312-9440-f7c5ae1acb3d";

function LoginScreen({ onAuthed }) {
  const [mode, setMode] = useState("login");   // "login" | "demande" | "forgot"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  // formulaire "Demander un accès"
  const [dem, setDem] = useState({ entreprise: "", dirigeant: "", email: "", telephone: "", nbAcces: 1, mdpSouhaite: "", codeGest: "", message: "" });
  const [demSent, setDemSent] = useState(false);
  const [hp, setHp] = useState(""); // honeypot anti-spam : rempli par les bots, invisible pour un humain
  const setD = (k, v) => setDem((s) => ({ ...s, [k]: v }));

  const submit = async () => {
    setError("");
    if (mode === "forgot") {
      if (!email.trim()) return;
      setBusy(true);
      try { await db.sendPasswordReset(email.trim()); setForgotSent(true); }
      catch (e) { setError("Impossible d'envoyer l'email de réinitialisation."); }
      setBusy(false);
      return;
    }
    if (mode === "login") {
      if (!email.trim() || !password) return;
      setBusy(true);
      try { await db.signIn(email.trim(), password); if (onAuthed) await onAuthed(); }
      catch (e) { setError("Email ou mot de passe incorrect."); setBusy(false); }
      return;
    }
    // mode === "demande"
    // Honeypot : si ce champ caché est rempli, c'est un bot → on fait semblant d'accepter sans rien envoyer.
    if (hp) { setDemSent(true); return; }
    if (!dem.entreprise.trim() || !dem.dirigeant.trim() || !dem.email.trim()) {
      setError("Renseignez au moins l'entreprise, le dirigeant et un email de contact."); return;
    }
    setBusy(true);
    try {
      await db.createDemandeAcces(dem);
      // notification email (best-effort : ne bloque pas si l'envoi échoue)
      try {
        await fetch("https://api.web3forms.com/submit", {
          method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            access_key: WEB3FORMS_KEY,
            subject: "MedPark — Nouvelle demande d'accès : " + dem.entreprise,
            from_name: "MedPark",
            Entreprise: dem.entreprise, Dirigeant: dem.dirigeant,
            Email: dem.email, Telephone: dem.telephone,
            "Nombre d'acces souhaites": dem.nbAcces,
            "Tarif estime": (1200 + 150 * dem.nbAcces).toLocaleString("fr-FR") + " EUR/an (1200 + " + dem.nbAcces + " x 150)",
            "Mot de passe souhaite": dem.mdpSouhaite, "Code gestionnaire souhaite": dem.codeGest,
            Message: dem.message,
          }),
        });
      } catch (e) { /* email best-effort */ }
      setDemSent(true);
    } catch (e) { setError("Impossible d'envoyer la demande : " + (e.message || "")); }
    setBusy(false);
  };

  return (
    <div className="flex min-h-full w-full items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark size={48} className="mb-3" />
          <div className="text-lg font-semibold text-slate-800">MedPark</div>
          <div className="text-sm text-slate-400">{mode === "login" ? "Connexion à votre espace" : mode === "demande" ? "Demander un accès au logiciel" : "Réinitialiser votre mot de passe"}</div>
        </div>

        {mode !== "forgot" && (
          <div className="mb-4 flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium">
            <button onClick={() => { setMode("login"); setError(""); }} className={`flex-1 rounded-md px-3 py-1.5 ${mode === "login" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Se connecter</button>
            <button onClick={() => { setMode("demande"); setError(""); }} className={`flex-1 rounded-md px-3 py-1.5 ${mode === "demande" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Demander un accès</button>
          </div>
        )}

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {mode === "demande" ? (
            demSent ? (
              <div className="text-center">
                <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check size={22} /></div>
                <p className="text-sm font-medium text-slate-800">Demande envoyée !</p>
                <p className="mt-1 text-sm text-slate-500">Merci. Nous revenons vers vous rapidement par email pour la suite et le tarif.</p>
                <button onClick={() => { setMode("login"); setDemSent(false); setDem({ entreprise: "", dirigeant: "", email: "", telephone: "", nbAcces: 1, mdpSouhaite: "", codeGest: "", message: "" }); }} className="mt-4 text-xs text-slate-500 underline hover:text-slate-700">← Retour à la connexion</button>
              </div>
            ) : (
              <>
                <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
                  <label>Ne pas remplir ce champ<input type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} /></label>
                </div>
                <Field label="Nom de l'entreprise"><input autoFocus value={dem.entreprise} onChange={(e) => setD("entreprise", e.target.value)} className={inputCls} placeholder="Ex : Loca Médical SARL" /></Field>
                <Field label="Nom du dirigeant"><input value={dem.dirigeant} onChange={(e) => setD("dirigeant", e.target.value)} className={inputCls} placeholder="Ex : Jean Dupont" /></Field>
                <Field label="Email de contact"><input type="email" value={dem.email} onChange={(e) => setD("email", e.target.value)} className={inputCls} placeholder="vous@entreprise.fr" /></Field>
                <Field label="Téléphone"><input value={dem.telephone} onChange={(e) => setD("telephone", e.target.value)} className={inputCls} placeholder="06 12 34 56 78" /></Field>
                <Field label="Combien d'accès souhaitez-vous ?">
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setD("nbAcces", Math.max(1, dem.nbAcces - 1))} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">−</button>
                    <span className="w-8 text-center text-lg font-semibold text-slate-800">{dem.nbAcces}</span>
                    <button type="button" onClick={() => setD("nbAcces", Math.min(50, dem.nbAcces + 1))} className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">+</button>
                  </div>
                  <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
                    <span className="font-medium text-slate-600">Qu'est-ce qu'un accès ?</span> Un accès est un code personnel qui permet à une personne d'utiliser le logiciel (le dirigeant, un magasinier, un commercial…). Chaque personne a le sien. Indiquez le nombre de personnes qui s'en serviront — nous pourrons l'ajuster ensemble.
                  </div>
                </Field>
                <div className="rounded-lg border border-teal-100 bg-teal-50/60 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  <div className="font-semibold text-teal-800">Tarif</div>
                  <div className="mt-0.5">Licence : 1 200 € / an, puis 150 € par accès / an.</div>
                  <div className="mt-1.5 flex items-center justify-between border-t border-teal-100 pt-1.5">
                    <span>Pour {dem.nbAcces} accès :</span>
                    <span className="text-sm font-semibold text-teal-800"><AnimatedNumber value={1200 + 150 * dem.nbAcces} /> € / an</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">1 200 € + {dem.nbAcces} × 150 € = {(1200 + 150 * dem.nbAcces).toLocaleString("fr-FR")} € · tarif indicatif, confirmé ensemble.</div>
                </div>
                <Field label="Mot de passe souhaité" hint="8 caractères minimum. Vous pourrez le changer ensuite.">
                  <input value={dem.mdpSouhaite} onChange={(e) => setD("mdpSouhaite", e.target.value)} className={inputCls} placeholder="Le mot de passe pour vous connecter" />
                </Field>
                <Field label="Code d'accès gestionnaire souhaité" hint="Le code personnel de votre premier utilisateur (le « gestionnaire »).">
                  <input value={dem.codeGest} onChange={(e) => setD("codeGest", e.target.value)} className={inputCls} placeholder="Un code de votre choix" />
                </Field>
                <Field label="Message (facultatif)">
                  <textarea value={dem.message} onChange={(e) => setD("message", e.target.value)} rows={3} className={inputCls} placeholder="Une question, une précision…" />
                </Field>
                {error && <p className="text-sm text-rose-600">{error}</p>}
                <button onClick={submit} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40"><Send size={15} /> {busy ? "Envoi…" : "Envoyer ma demande"}</button>
              </>
            )
          ) : (
            <>
              <Field label="Email"><input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="vous@exemple.fr" /></Field>
              {mode !== "forgot" && (
                <Field label="Mot de passe"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} className={inputCls} placeholder="••••••••" /></Field>
              )}
              {mode === "forgot" && forgotSent && (
                <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Si un compte existe pour cet email, un lien de réinitialisation vient d'être envoyé. Vérifiez votre boîte mail (et vos spams).</p>
              )}
              {error && <p className="text-sm text-rose-600">{error}</p>}
              {!(mode === "forgot" && forgotSent) && (
                <button onClick={submit} disabled={busy} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{busy ? "Veuillez patienter…" : mode === "login" ? "Se connecter" : "Envoyer le lien"}</button>
              )}
              {mode === "login" && (
                <button onClick={() => { setMode("forgot"); setError(""); setForgotSent(false); }} className="w-full text-center text-xs text-slate-400 hover:text-slate-600">Mot de passe oublié ?</button>
              )}
            </>
          )}
        </div>
        <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-400">
          {mode === "login" ? "Pas encore client ? Cliquez sur « Demander un accès »."
            : mode === "demande" ? "Un accès est ouvert manuellement après étude de votre demande."
            : <button onClick={() => { setMode("login"); setError(""); setForgotSent(false); }} className="text-slate-500 underline hover:text-slate-700">← Retour à la connexion</button>}
        </p>
      </div>
    </div>
  );
}

function NoAccess({ email, onLogout }) {
  return (
    <div className="flex min-h-full w-full items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm text-center">
        <div className="mb-3 inline-grid h-12 w-12 place-items-center rounded-xl bg-amber-100 text-amber-700"><Shield size={24} /></div>
        <div className="text-lg font-semibold text-slate-800">Compte non rattaché</div>
        <p className="mt-2 text-sm text-slate-500">Le compte <span className="font-medium">{email}</span> n'est associé à aucun espace pour le moment. Contactez l'administrateur MedPark.</p>
        <button onClick={onLogout} className="mt-5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">Se déconnecter</button>
      </div>
    </div>
  );
}

function StepDot({ n, active, done, label }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${done ? "bg-teal-600 text-white" : active ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-400"}`}>
        {done ? <Check size={13} /> : n}
      </span>
      <span className={`text-xs font-medium ${active || done ? "text-slate-700" : "text-slate-400"}`}>{label}</span>
    </div>
  );
}

/* ================================================================== *
 *  ROOT — login → main app, plus a separate admin app
 * ================================================================== */
/* ================================================================== *
 *  ESPACE ENTREPRISE — gestion des accès + entrée dans le logiciel
 * ================================================================== */
function ClientSpace({ store, setStore, profile, onLogout }) {
  const establishmentName = profile.establishmentName;
  const etbId = profile.membre.etablissement_id;

  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState(null);   // accès authentifié (après code)
  const [inApp, setInApp] = useState(false);       // dans le logiciel

  const reloadList = async () => {
    setLoading(true);
    try { setList(await db.listAcces()); } catch (e) { setList([]); }
    setLoading(false);
  };
  useEffect(() => { reloadList(); }, []);

  // Dans le logiciel
  if (current && inApp) {
    return (
      <MainApp
        store={store} setStore={setStore}
        access={{ sections: current.sections, establishmentId: etbId, establishmentName, accessLabel: current.label }}
        mode="session"
        onExit={() => { setInApp(false); if (!current.gestionnaire) setCurrent(null); }}
      />
    );
  }
  // Gestionnaire connecté -> console de gestion
  if (current && current.gestionnaire) {
    return (
      <ManagerSpace
        establishmentName={establishmentName}
        onOpenApp={() => setInApp(true)}
        onSwitch={() => setCurrent(null)}
        onLogout={onLogout}
      />
    );
  }
  if (loading) {
    return <LogoLoader />;
  }
  // Aucun accès -> créer le premier (gestionnaire)
  if (list.length === 0) {
    return (
      <FirstAccess establishmentName={establishmentName} onLogout={onLogout}
        onCreated={(acc) => { setList([acc]); setCurrent(acc); }} />
    );
  }
  // Écran de code (porte personnelle)
  const onCode = (code) => {
    const match = list.find((a) => String(a.code) === String(code).trim());
    if (!match) return false;
    setCurrent(match);
    if (!match.gestionnaire) setInApp(true);
    return true;
  };
  return <CodeGate establishmentName={establishmentName} onCode={onCode} onLogout={onLogout} />;
}

function AuthShell({ establishmentName, title, children, onLogout }) {
  return (
    <div className="flex min-h-full w-full items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark size={48} className="mb-3" />
          <div className="text-lg font-semibold text-slate-800">MedPark</div>
          <div className="text-sm text-teal-700">{establishmentName}</div>
          <div className="mt-1 text-sm text-slate-400">{title}</div>
        </div>
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">{children}</div>
        {onLogout && (
          <button onClick={onLogout} className="mt-4 w-full text-center text-xs text-slate-400 hover:text-slate-600">Se déconnecter de l'entreprise</button>
        )}
      </div>
    </div>
  );
}

function CodeGate({ establishmentName, onCode, onLogout }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    if (!code.trim()) return;
    if (!onCode(code)) setErr("Code incorrect.");
  };
  return (
    <AuthShell establishmentName={establishmentName} title="Entrez votre code d'accès" onLogout={onLogout}>
      <Field label="Code d'accès">
        <input autoFocus value={code} onChange={(e) => { setCode(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && submit()} className={`${inputCls} plex-mono tracking-widest`} placeholder="Votre code" />
      </Field>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <button onClick={submit} disabled={!code.trim()} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Continuer</button>
      <p className="text-center text-[11px] text-slate-400">Votre code vous est fourni par le gestionnaire de votre entreprise.</p>
    </AuthShell>
  );
}

function FirstAccess({ establishmentName, onCreated, onLogout }) {
  const [label, setLabel] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async () => {
    if (!label.trim() || code.trim().length < 4) { setErr("Indiquez un nom et un code d'au moins 4 caractères."); return; }
    setBusy(true); setErr("");
    try {
      const acc = await db.createAcces(label.trim(), SECTIONS.map((s) => s.id), code.trim(), true);
      onCreated(acc);
    } catch (e) { setErr("Erreur : " + (e.message || "")); setBusy(false); }
  };
  return (
    <AuthShell establishmentName={establishmentName} title="Créez l'accès gestionnaire" onLogout={onLogout}>
      <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">Ce premier accès est le <strong>gestionnaire</strong> : c'est lui qui pourra créer et gérer tous les autres accès. Choisissez son code et gardez-le.</p>
      <Field label="Nom de l'accès gestionnaire"><input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} className={inputCls} placeholder="Ex : Direction" /></Field>
      <Field label="Code du gestionnaire" hint="4 caractères minimum. C'est vous qui le choisissez.">
        <input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} className={`${inputCls} plex-mono tracking-widest`} placeholder="Choisissez un code" />
      </Field>
      <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-500" />
        <span><strong>N'oubliez pas ce code</strong> : c'est lui qui gère toute votre entreprise. Notez-le précieusement et gardez-le en lieu sûr.</span>
      </div>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      <button onClick={submit} disabled={busy} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{busy ? "Veuillez patienter…" : "Créer l'accès gestionnaire"}</button>
    </AuthShell>
  );
}

function ManagerSpace({ establishmentName, onOpenApp, onSwitch, onLogout }) {
  const [tab, setTab] = useState("acces");          // acces | abonnement
  const [list, setList] = useState([]);
  const [nbMax, setNbMax] = useState(1);
  const [statut, setStatut] = useState("actif");
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);
  const notify = (m) => { setToast(m); setTimeout(() => setToast(null), 2600); };

  // création d'un accès
  const [open, setOpen] = useState(false);
  const blank = { label: "", code: "", mode: "full", sections: SECTIONS.map((s) => s.id), gestionnaire: false };
  const [af, setAf] = useState(blank);

  const reload = async () => {
    setLoading(true);
    try {
      const [acc, abo] = await Promise.all([db.listAcces(), db.getMyAbonnement()]);
      setList(acc); setNbMax(abo ? abo.nbAcces : 1); setStatut(abo ? abo.statut : "actif");
    } catch (e) { notify("Erreur de connexion à la base : " + e.message); }
    setLoading(false);
  };
  useEffect(() => { reload(); }, []);

  const used = list.length;
  const restants = Math.max(0, nbMax - used);
  const suspendu = statut === "suspendu" || statut === "annule";

  const openNew = () => { setAf(blank); setOpen(true); };
  const saveNew = async () => {
    const code = af.code.trim();
    if (list.some((a) => String(a.code) === code)) { notify("Ce code est déjà utilisé par un autre accès."); return; }
    const sections = af.mode === "full" ? SECTIONS.map((s) => s.id) : af.sections;
    try {
      await db.createAcces(af.label.trim(), sections, code, af.gestionnaire);
      await reload();
      notify("Accès créé.");
    } catch (e) { notify("Erreur : " + e.message); return; }
    setOpen(false);
  };
  const remove = async (a) => {
    try { await db.deleteAcces(a.id); await reload(); notify("Accès supprimé."); }
    catch (e) { notify("Erreur : " + e.message); }
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-slate-50">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 md:px-5">
        <LogoMark size={36} />
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-tight text-slate-800">MedPark</div>
          <div className="truncate text-[11px] font-medium text-teal-700">{establishmentName}</div>
        </div>
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm font-medium md:ml-6">
          <button onClick={() => setTab("acces")} className={`rounded-md px-3 py-1.5 ${tab === "acces" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Mes accès</button>
          <button onClick={() => setTab("abonnement")} className={`rounded-md px-3 py-1.5 ${tab === "abonnement" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>Mon abonnement</button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button onClick={onOpenApp} disabled={suspendu} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40"><ArrowRight size={15} /> Ouvrir le logiciel</button>
          <button onClick={onSwitch} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"><KeyRound size={15} /> Changer d'accès</button>
          <button onClick={onLogout} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"><LogOut size={15} /> Se déconnecter</button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
        <div className="mx-auto max-w-4xl">
          {tab === "abonnement" ? (
            <MonAbonnement notify={notify} establishmentName={establishmentName} onChanged={reload} />
          ) : (
            <div>
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-slate-800">Gestion des accès</h1>
                  <p className="mt-0.5 text-sm text-slate-400">Créez les accès qui ouvriront le logiciel. Chaque accès a son propre code.</p>
                </div>
                <button onClick={openNew} disabled={restants <= 0} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40"><Plus size={16} /> Créer un accès</button>
              </div>

              {suspendu && (
                <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <span className="font-medium">Compte suspendu.</span> L'accès au logiciel est bloqué. Contactez MedPark pour réactiver votre abonnement.
                </div>
              )}

              <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
                <KeyRound size={16} className="text-teal-600" />
                <span className="font-medium text-slate-700">{used} / {nbMax} accès utilisés</span>
                <span className="text-slate-300">·</span>
                <span className={restants > 0 ? "text-emerald-700" : "text-rose-600"}>{restants} accès restant(s) à créer</span>
                <span className="ml-auto text-xs text-slate-400">Nombre d'accès défini par votre abonnement</span>
              </div>

              {loading ? null : list.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center">
                  <KeyRound size={28} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm text-slate-500">Aucun accès pour l'instant. Créez votre premier accès pour commencer.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {list.map((a) => (
                    <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-500"><KeyRound size={16} /></div>
                          <div>
                            <div className="font-medium text-slate-800">{a.label}</div>
                            <div className="plex-mono text-xs text-slate-400">Code : {a.code}</div>
                          </div>
                        </div>
                        <button onClick={() => remove(a)} title="Supprimer" className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={16} /></button>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                        {a.gestionnaire && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">Gestionnaire</span>}
                        {a.sections.length === SECTIONS.length
                          ? <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 ring-1 ring-inset ring-teal-600/20">Accès complet</span>
                          : SECTIONS.filter((s) => a.sections.includes(s.id)).map((s) => <span key={s.id} className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500">{s.label}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* modal création d'accès */}
      <Modal open={open} onClose={() => setOpen(false)} title="Créer un accès">
        <div className="space-y-4">
          <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">Vous définissez vous-même le code de cet accès et vous le communiquez à la personne concernée. C'est avec ce code qu'elle ouvrira le logiciel.</p>
          <Field label="Nom de l'accès"><input autoFocus value={af.label} onChange={(e) => setAf((s) => ({ ...s, label: e.target.value }))} className={inputCls} placeholder="Ex : Accueil, Logistique, Direction…" /></Field>
          <Field label="Code d'accès"><input value={af.code} onChange={(e) => setAf((s) => ({ ...s, code: e.target.value }))} className={`${inputCls} plex-mono tracking-widest`} placeholder="Ex : 4821" /></Field>
          <button onClick={() => setAf((s) => ({ ...s, gestionnaire: !s.gestionnaire }))} className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50">
            <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${af.gestionnaire ? "border-amber-600 bg-amber-600 text-white" : "border-slate-300"}`}>{af.gestionnaire && <Check size={12} />}</span>
            <span><span className="font-medium">Peut gérer les accès</span><br /><span className="text-xs text-slate-400">Cette personne pourra créer/supprimer des accès et voir l'abonnement.</span></span>
          </button>
          {af.gestionnaire && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-500" />
              <span><strong>Ce code gère l'entreprise.</strong> Ne le communiquez qu'à une personne de confiance et notez-le précieusement.</span>
            </div>
          )}
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Droits d'accès</span>
            <div className="grid grid-cols-2 gap-2">
              {[["full", "Accès complet"], ["custom", "Accès personnalisé"]].map(([v, l]) => (
                <button key={v} onClick={() => setAf((s) => ({ ...s, mode: v }))} className={`rounded-lg border px-3 py-2.5 text-sm font-medium ${af.mode === v ? "border-teal-600 bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</button>
              ))}
            </div>
          </div>
          {af.mode === "custom" && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-50 p-3">
              {SECTIONS.map((s) => {
                const on = af.sections.includes(s.id);
                return (
                  <button key={s.id} onClick={() => setAf((st) => ({ ...st, sections: on ? st.sections.filter((x) => x !== s.id) : [...st.sections, s.id] }))} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-white">
                    <span className={`grid h-4 w-4 place-items-center rounded border ${on ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300"}`}>{on && <Check size={12} />}</span>
                    {s.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={!af.label.trim() || !af.code.trim() || (af.mode === "custom" && af.sections.length === 0)} onClick={saveNew} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Créer l'accès</button>
        </div>
      </Modal>

      {toast && <div className="mp-toast fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}

function Empty({ icon: Icon, msg }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center">
      {Icon && <Icon size={28} className="mx-auto mb-2 text-slate-300" />}
      <p className="text-sm text-slate-400">{msg}</p>
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch() {}
  render() {
    if (this.state.error) {
      const msg = (this.state.error && this.state.error.message) || String(this.state.error);
      return (
        <div style={{ padding: 24, fontFamily: "system-ui, sans-serif", maxWidth: 640, margin: "40px auto" }}>
          <h2 style={{ color: "#b91c1c", marginBottom: 8 }}>Une erreur est survenue</h2>
          <p style={{ color: "#64748b", fontSize: 14, marginBottom: 12 }}>Recopiez ce message pour le diagnostic :</p>
          <pre style={{ whiteSpace: "pre-wrap", background: "#f1f5f9", padding: 12, borderRadius: 8, fontSize: 12, color: "#0f172a" }}>{msg}</pre>
          <button onClick={() => window.location.reload()} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer" }}>Recharger</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ResetPassword({ onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);

  const submit = async () => {
    if (pw.length < 8) { setErr("8 caractères minimum."); return; }
    if (pw !== pw2) { setErr("Les deux mots de passe ne correspondent pas."); return; }
    setBusy(true); setErr("");
    try { await db.updatePassword(pw); setOk(true); }
    catch (e) { setErr("Erreur : " + (e.message || "")); setBusy(false); }
  };

  return (
    <div className="flex min-h-full w-full items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark size={48} className="mb-3" />
          <div className="text-lg font-semibold text-slate-800">Nouveau mot de passe</div>
        </div>
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          {ok ? (
            <>
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Mot de passe mis à jour. Vous pouvez continuer.</p>
              <button onClick={onDone} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800">Continuer</button>
            </>
          ) : (
            <>
              <Field label="Nouveau mot de passe" hint="8 caractères minimum.">
                <input autoFocus type="password" value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} placeholder="••••••••" />
              </Field>
              <Field label="Confirmer le mot de passe">
                <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} className={inputCls} placeholder="••••••••" />
              </Field>
              {err && <p className="text-sm text-rose-600">{err}</p>}
              <button onClick={submit} disabled={busy} className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">{busy ? "Veuillez patienter…" : "Enregistrer le mot de passe"}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [store, setStore] = useState({
    warehouses: seedWarehouses, patients: seedPatients, partenaires: seedPartenaires, products: seedProducts,
    reservations: seedReservations, transfers: seedTransfers,
    establishments: seedEstablishments, accesses: seedAccesses,
  });
  const [preview, setPreview] = useState(null);
  const [auth, setAuth] = useState({ status: "loading", profile: null });
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap";
    document.head.appendChild(link);
    const style = document.createElement("style");
    style.textContent = `
      .pm-root, .pm-root * { font-family: 'IBM Plex Sans', system-ui, -apple-system, sans-serif; }
      .pm-root .plex-mono { font-family: 'IBM Plex Mono', monospace; }

      /* ---- Animations MedPark ---- */
      @keyframes mp-fade { from { opacity:0; transform:translateY(14px); } to { opacity:1; transform:none; } }
      @keyframes mp-rise { from { opacity:0; transform:translateY(14px) scale(.985); } to { opacity:1; transform:none; } }
      @keyframes mp-back { from { opacity:0; } to { opacity:1; } }
      @keyframes mp-card { from { opacity:0; transform:translateY(16px) scale(.94); } to { opacity:1; transform:none; } }
      @keyframes mp-spin { to { transform:rotate(360deg); } }
      @keyframes mp-breathe { 0%,100% { transform:scale(.9); opacity:.85; } 50% { transform:scale(1.06); opacity:1; } }

      .pm-root button, .pm-root [role="button"] { transition: transform .12s cubic-bezier(.22,1,.36,1), box-shadow .2s ease, background-color .2s ease, color .15s ease; }
      .pm-root button:active { transform: scale(.96); }

      .pm-root .mp-page { animation: mp-fade .62s cubic-bezier(.16,1,.3,1) both; }
      .pm-root .mp-modal-back { animation: mp-back .34s ease both; }
      .pm-root .mp-modal-card { animation: mp-card .52s cubic-bezier(.16,1,.3,1) both; }

      .pm-root .mp-list > * { animation: mp-rise .66s cubic-bezier(.16,1,.3,1) both; }
      .pm-root .mp-list > *:nth-child(1){animation-delay:.02s}
      .pm-root .mp-list > *:nth-child(2){animation-delay:.11s}
      .pm-root .mp-list > *:nth-child(3){animation-delay:.22s}
      .pm-root .mp-list > *:nth-child(4){animation-delay:.33s}
      .pm-root .mp-list > *:nth-child(5){animation-delay:.44s}
      .pm-root .mp-list > *:nth-child(6){animation-delay:.55s}
      .pm-root .mp-list > *:nth-child(7){animation-delay:.66s}
      .pm-root .mp-list > *:nth-child(8){animation-delay:.77s}

      .pm-root .mp-loader { position:relative; width:72px; height:72px; display:grid; place-items:center; }
      .pm-root .mp-halo { position:absolute; inset:0; border-radius:50%; background:conic-gradient(from 0deg, rgba(45,212,191,0) 0 20%, #2dd4bf, #0f766e 92%, rgba(45,212,191,0)); -webkit-mask:radial-gradient(farthest-side, #0000 calc(100% - 5px), #000 calc(100% - 4px)); mask:radial-gradient(farthest-side, #0000 calc(100% - 5px), #000 calc(100% - 4px)); animation:mp-spin 1.1s linear infinite; }
      .pm-root .mp-loader img { width:42px; height:42px; object-fit:contain; animation:mp-breathe 1.9s cubic-bezier(.22,1,.36,1) infinite; }

      @keyframes mp-reveal { from { opacity:0; max-height:0; transform:translateY(-4px); } to { opacity:1; max-height:420px; transform:none; } }
      .pm-root .mp-reveal { overflow:hidden; animation: mp-reveal .4s cubic-bezier(.16,1,.3,1) both; }
      @keyframes mp-toast { from { opacity:0; transform:translate(-50%,16px); } to { opacity:1; transform:translate(-50%,0); } }
      .pm-root .mp-toast { animation: mp-toast .4s cubic-bezier(.16,1,.3,1) both; }
      .pm-root [class*="ring-inset"] { transition: background-color .35s ease, color .35s ease, box-shadow .35s ease; }
      .pm-root .mp-list > * { transition: box-shadow .2s ease, border-color .2s ease; }
      .pm-root .mp-list > *:hover { box-shadow: 0 12px 26px rgba(0,0,0,.10); }

      @media (prefers-reduced-motion: reduce) {
        .pm-root *, .pm-root *::before, .pm-root *::after { animation-duration:.001ms !important; animation-iteration-count:1 !important; transition-duration:.001ms !important; }
      }
    `;
    document.head.appendChild(style);
    return () => { link.remove(); style.remove(); };
  }, []);

  // Charge (ou recharge) le profil de l'utilisateur connecté.
  const loadProfile = async () => {
    try {
      const session = await db.getSession();
      if (!session) { setAuth({ status: "out", profile: null }); return; }
      const profile = await db.getMyProfile();
      setAuth({ status: "in", profile });
    } catch (e) {
      setAuth({ status: "out", profile: null });
    }
  };
  useEffect(() => {
    loadProfile();
    const unsub = db.onAuthChange((event) => {
      if (event === "PASSWORD_RECOVERY") { setRecovery(true); return; }
      loadProfile();
    });
    return unsub;
  }, []);

  const logout = async () => { setPreview(null); try { await db.signOut(); } catch (e) {} };
  const startPreview = (access, etb) => {
    setPreview({ sections: access.sections, establishmentId: etb.id, establishmentName: etb.name, accessLabel: access.label, code: access.code });
  };
  const exitPreview = () => setPreview(null);

  let content;
  if (recovery) {
    content = <ResetPassword onDone={() => { setRecovery(false); loadProfile(); }} />;
  } else if (auth.status === "loading") {
    content = <LogoLoader />;
  } else if (auth.status === "out") {
    content = <LoginScreen onAuthed={loadProfile} />;
  } else {
    const prof = auth.profile;
    if (preview) {
      content = <MainApp store={store} setStore={setStore} access={preview} mode="preview" onExit={exitPreview} />;
    } else if (!prof || !prof.membre) {
      content = <NoAccess email={prof && prof.user ? prof.user.email : ""} onLogout={logout} />;
    } else if (prof.membre.role === "admin") {
      content = <AdminApp onLogout={logout} />;
    } else {
      content = <ClientSpace store={store} setStore={setStore} profile={prof} onLogout={logout} />;
    }
  }

  return (
    <div className="pm-root flex h-screen w-full flex-col bg-slate-50 text-slate-800">
      <div className="min-h-0 flex-1"><ErrorBoundary>{content}</ErrorBoundary></div>
    </div>
  );
}
