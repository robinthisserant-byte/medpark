import React, { useState, useMemo, useEffect, useRef } from "react";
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className={`mt-10 w-full ${wide ? "max-w-3xl" : "max-w-lg"} rounded-2xl bg-white shadow-xl ring-1 ring-slate-200`}>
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
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-teal-700 text-white">
            <Package size={18} />
          </div>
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
                  <div className="ml-4 mt-0.5 space-y-0.5 border-l border-slate-100 pl-3">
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

        <div className="flex-1 px-4 py-6 md:px-8">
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
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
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
function openPrintSheet(title, inner) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open();
  w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${SHEET_STYLES}</style></head><body>${inner}<scr` + `ipt>window.addEventListener('load',function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},300);});</scr` + `ipt></body></html>`);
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
  openPrintSheet("Fiche de réparation — MedPark", inner);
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
  openPrintSheet("Inventaire — MedPark", inner);
}
function printBonLivraison(res, prod, pat, helpers, signature) {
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
    <div class="sign"><div class="line">Signature livreur</div><div class="line">Signature client${signature ? `<br><img src="${signature}" style="max-height:70px;margin-top:4px"/>` : ""}</div></div>`;
  openPrintSheet("Bon de livraison — MedPark", inner);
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

function ResDetail({ res, onClose, onEnd, onArchive, store, helpers }) {
  const [closing, setClosing] = useState(false);
  const [returnWh, setReturnWh] = useState("");
  const [bon, setBon] = useState(false);
  useEffect(() => { setClosing(false); setBon(false); setReturnWh(res?.returnWh || ""); }, [res]);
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
          <button onClick={() => setBon(true)} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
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

      <Modal open={bon} onClose={() => setBon(false)} title="Bon de livraison" wide>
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
          <div className="mt-6 grid grid-cols-2 gap-8 border-t border-slate-100 pt-4 text-xs text-slate-400">
            <div>Signature livreur<div className="mt-8 border-t border-slate-300" /></div>
            <div>Signature client<div className="mt-8 border-t border-slate-300" /></div>
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <button onClick={() => printBonLivraison(res, prod, pat, helpers)} className="inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-900"><FileText size={15} /> Générer le PDF</button>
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

        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-5">
          <button onClick={openChange} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"><Pencil size={15} /> Modifier le nombre d'accès</button>
        </div>

        <p className="mt-4 text-[11px] text-slate-400">Le paiement en ligne (carte bancaire, factures téléchargeables) sera activé prochainement. En attendant, pour toute question de facturation, contactez MedPark.</p>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Nombre d'accès">
        <div className="rounded-xl bg-slate-50 p-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setChoice((n) => Math.max(1, n - 1))} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-white">−</button>
            <span className="w-10 text-center text-xl font-semibold text-slate-800">{choice}</span>
            <button type="button" onClick={() => setChoice((n) => Math.min(50, n + 1))} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-white">+</button>
            <span className="text-sm text-slate-400">× {euros(PRIX_PAR_ACCES_MOIS)}/mois</span>
          </div>
          <div className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-600">Nouveau total : <span className="font-semibold text-slate-800">{euros(mensuel(choice))} / mois</span></div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
          <button disabled={choice === nb} onClick={saveChange} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-teal-800 disabled:opacity-40">Enregistrer</button>
        </div>
      </Modal>

      {/* ---------- Zone sensible : résiliation / suppression ---------- */}
      <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50/40 p-6">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-800"><AlertTriangle size={16} /> Zone sensible</h3>

        {sub.statut === "annule" ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-700">Abonnement résilié</p>
              <p className="text-xs text-slate-500">L'accès au logiciel est bloqué. Vous pouvez le réactiver à tout moment.</p>
            </div>
            <button disabled={busy} onClick={doReactiver} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-emerald-700 disabled:opacity-40"><RotateCcw size={15} /> Réactiver mon abonnement</button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-slate-700">Résilier mon abonnement</p>
              <p className="text-xs text-slate-500">Arrête l'abonnement et bloque l'accès au logiciel. Vos données sont conservées.</p>
            </div>
            <button disabled={busy} onClick={() => setResilOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40">Résilier</button>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-rose-200 pt-4">
          <div>
            <p className="text-sm font-medium text-slate-700">Supprimer définitivement mon compte</p>
            <p className="text-xs text-slate-500">Efface l'entreprise, tout son contenu et le compte de connexion. Action irréversible.</p>
          </div>
          <button onClick={() => { setDelStep(1); setDelText(""); setDelOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700"><Trash2 size={15} /> Supprimer mon compte</button>
        </div>
      </div>

      {/* modal résiliation */}
      <Modal open={resilOpen} onClose={() => !busy && setResilOpen(false)} title="Résilier l'abonnement">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">Votre abonnement sera résilié et l'accès au logiciel sera bloqué pour tous vos accès. Vos données restent conservées et vous pourrez réactiver l'abonnement plus tard depuis cette page.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setResilOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
            <button disabled={busy} onClick={doResilier} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-rose-700 disabled:opacity-40">{busy ? "Veuillez patienter…" : "Résilier mon abonnement"}</button>
          </div>
        </div>
      </Modal>

      {/* modal suppression de compte (double confirmation) */}
      <Modal open={delOpen} onClose={() => !busy && setDelOpen(false)} title="Supprimer définitivement le compte">
        {delStep === 1 ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-rose-50 p-4 text-sm text-rose-800">
              <p className="font-semibold">Cette action est irréversible.</p>
              <p className="mt-1">En supprimant votre compte, vous effacez définitivement :</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                <li>tout votre matériel et son inventaire</li>
                <li>toutes les réservations et les transferts</li>
                <li>tous les accès et leurs codes</li>
                <li>votre entreprise et votre compte de connexion</li>
              </ul>
            </div>
            <p className="text-sm text-slate-500">Personne ne pourra récupérer ces données. Êtes-vous sûr de vouloir continuer ?</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDelOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Annuler</button>
              <button onClick={() => setDelStep(2)} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700">Continuer</button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Dernière étape. Pour confirmer, tapez le nom exact de votre entreprise :</p>
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-center text-sm font-semibold text-slate-800">{establishmentName}</p>
            <input autoFocus value={delText} onChange={(e) => setDelText(e.target.value)} className={inputCls} placeholder="Nom de l'entreprise" />
            <div className="flex justify-end gap-2">
              <button disabled={busy} onClick={() => setDelStep(1)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40">Retour</button>
              <button disabled={busy || delText.trim() !== (establishmentName || "").trim()} onClick={doDelete} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white enabled:hover:bg-rose-700 disabled:opacity-40"><Trash2 size={15} /> {busy ? "Suppression…" : "Supprimer définitivement"}</button>
            </div>
          </div>
        )}
      </Modal>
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
    setCf(d ? { ...emptyCreate, companyName: d.entreprise || "", email: d.email || "", nbAcces: d.nbAcces || 1 } : emptyCreate);
    setCreateOpen(true);
  };
  const submitCreate = async () => {
    if (!cf.companyName.trim() || !cf.email.trim() || cf.password.length < 6 || !cf.codeGestionnaire.trim()) {
      notify("Renseignez le nom, un email, un mot de passe (6 car. min) et le code gestionnaire."); return;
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
    try { await db.setDemandeStatut(d.id, statut); setDemandes(await db.listDemandes()); notify(statut === "traitee" ? "Demande marquée traitée." : "Demande refusée."); }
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
  const demStatut = { nouvelle: { label: "Nouvelle", cls: "bg-amber-50 text-amber-700 ring-amber-600/20" }, traitee: { label: "Traitée", cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/20" }, refusee: { label: "Refusée", cls: "bg-slate-100 text-slate-500 ring-slate-400/20" } };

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
                <div className="space-y-3">
                  {demandes.map((d) => {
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
                        {d.message && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{d.message}</p>}
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                          <button onClick={() => openCreate(d)} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"><UserPlus size={14} /> Créer l'entreprise</button>
                          {d.statut !== "traitee" && <button onClick={() => traiterDemande(d, "traitee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50"><Check size={14} /> Marquer traitée</button>}
                          {d.statut !== "refusee" && <button onClick={() => traiterDemande(d, "refusee")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-50"><X size={14} /> Refuser</button>}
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
            <Field label="Mot de passe" hint="6 caractères minimum."><input value={cf.password} onChange={(e) => setC("password", e.target.value)} className={inputCls} placeholder="à communiquer au client" /></Field>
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

      {toast && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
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
  const [dem, setDem] = useState({ entreprise: "", dirigeant: "", email: "", telephone: "", nbAcces: 1, message: "" });
  const [demSent, setDemSent] = useState(false);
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
            "Nombre d'acces souhaites": dem.nbAcces, Message: dem.message,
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
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-teal-700 text-white"><Package size={24} /></div>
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
                <button onClick={() => { setMode("login"); setDemSent(false); setDem({ entreprise: "", dirigeant: "", email: "", telephone: "", nbAcces: 1, message: "" }); }} className="mt-4 text-xs text-slate-500 underline hover:text-slate-700">← Retour à la connexion</button>
              </div>
            ) : (
              <>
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
                <Field label="Message (facultatif)"><textarea value={dem.message} onChange={(e) => setD("message", e.target.value)} rows={2} className={inputCls} placeholder="Votre besoin, vos questions…" /></Field>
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
    return <div className="flex h-full w-full items-center justify-center text-sm text-slate-400">Chargement…</div>;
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
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-teal-700 text-white"><Package size={24} /></div>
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
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-teal-700 text-white"><Package size={18} /></div>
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

      {toast && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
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
    if (pw.length < 6) { setErr("6 caractères minimum."); return; }
    if (pw !== pw2) { setErr("Les deux mots de passe ne correspondent pas."); return; }
    setBusy(true); setErr("");
    try { await db.updatePassword(pw); setOk(true); }
    catch (e) { setErr("Erreur : " + (e.message || "")); setBusy(false); }
  };

  return (
    <div className="flex min-h-full w-full items-center justify-center bg-slate-100 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-teal-700 text-white"><Package size={24} /></div>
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
              <Field label="Nouveau mot de passe" hint="6 caractères minimum.">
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
    content = <div className="flex min-h-full w-full items-center justify-center text-sm text-slate-400">Chargement…</div>;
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
