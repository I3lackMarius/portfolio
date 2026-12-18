const rows = [
  {
    id: "diall",
    name: "DIALL",
    href: "https://diall.eu/",
    image: "/assets/projects/diall.svg",
    tags: ["React", "Three.js", "WebGL"],
    it: "Sito per un’azienda di distributori automatici. Una vending machine 3D accompagna il visitatore tra servizi, installazione, rifornimento e assistenza.",
    gb: "Website for a vending machine operator. An interactive 3D vending machine introduces its services, installation, restocking and maintenance.",
  },
  {
    id: "celona",
    hidden: true,
    name: "Celona Assicurazioni",
    image: "/assets/projects/celona.svg",
    tags: ["Three.js", "WebGL", "Netlify"],
    it: "Sito per uno studio di consulenza assicurativa. Un’isola 3D racconta i servizi, poi si trasforma nel mappamondo della scrivania interattiva.",
    gb: "Website for an insurance advisory practice. A 3D island introduces its services, then becomes the globe on an interactive desk.",
    statusIt: "In attesa del lancio",
    statusGb: "Launch pending",
  },
  {
    id: "scada",
    hidden: true,
    name: "l3lack Studio · HMI/SCADA",
    image: "/assets/projects/scada.svg",
    tags: ["SCADA", "Three.js", "OPC UA"],
    it: "Prototipo web per progettare interfacce industriali: componi la scena 3D, associ le variabili e simuli il flusso produttivo prima del rilascio.",
    gb: "Web prototype for industrial interfaces: assemble a 3D scene, map machine variables and simulate production before deployment.",
    statusIt: "Prototipo privato",
    statusGb: "Private prototype",
  },
];

const colors = ["blue-text-gradient", "green-text-gradient", "pink-text-gradient"];

export function featuredProjects(language) {
  const italian = language?.toLowerCase().startsWith("it");
  return rows.filter(({ hidden }) => !hidden).map(({ id, name, href, image, tags, it, gb, statusIt, statusGb }) => ({
    id, name, image, href,
    description: italian ? it : gb,
    status: italian ? statusIt : statusGb,
    action: italian ? "Visita il sito" : "Visit website",
    tags: tags.map((tag, index) => ({ name: tag, color: colors[index] })),
  }));
}

const legacyIds = ["face-recognition", "photocard", "project-invitation"];

export function portfolioProjects(language, translated, fallback) {
  const featured = featuredProjects(language);
  const legacy = legacyIds.map((id, index) => {
    const localized = translated?.[index];
    const valid = typeof localized?.name === "string" && Array.isArray(localized.tags);
    return { ...(valid ? localized : fallback[index]), id, action: featured[0].action };
  });
  return [...featured, ...legacy.filter(({ id }) => id !== "face-recognition")];
}
