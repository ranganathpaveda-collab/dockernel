import { redactSensitiveData } from './redactor.mjs';

function cleanLabel(val, maxLen = 80) {
  const { redacted } = redactSensitiveData(String(val ?? ''));
  return String(redacted || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Parse .mmd / .mermaid diagram files locally.
 */
export function parseMermaidDiagram(relPath, content) {
  const raw = String(content || '');
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'));
  const typeMatch = (lines[0] || '').match(/^(flowchart|graph|sequenceDiagram|erDiagram|classDiagram|stateDiagram(?:-v2)?|gantt|pie|gitGraph|C4Context)\b/i);
  const diagramType = typeMatch ? typeMatch[1] : 'flowchart';

  const nodeMap = new Map();
  const edges = [];

  for (const line of lines.slice(1)) {
    // Edge patterns: A --> B, A -->|label| B, A -.-> B, A ==> B, A -> B
    const edgeMatch = line.match(/^([A-Za-z0-9_.-]+)(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\})?\s*(?:--?>|-\.->|==>|-->>|->>)\s*(?:\|([^|]+)\|\s*)?([A-Za-z0-9_.-]+)(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\})?/);
    if (edgeMatch) {
      const from = cleanLabel(edgeMatch[1], 40);
      const label = edgeMatch[2] ? cleanLabel(edgeMatch[2], 40) : '';
      const to = cleanLabel(edgeMatch[3], 40);
      edges.push({ from, to, label });
      if (!nodeMap.has(from)) nodeMap.set(from, from);
      if (!nodeMap.has(to)) nodeMap.set(to, to);
    }

    const nodeRe = /\b([A-Za-z0-9_.-]+)\s*(?:\[\s*"?([^"\]]+)"?\s*\]|\(\s*"?([^")]+)"?\s*\))/g;
    let m;
    while ((m = nodeRe.exec(line)) !== null) {
      const id = cleanLabel(m[1], 40);
      const lbl = cleanLabel(m[2] || m[3] || m[1], 60);
      nodeMap.set(id, lbl);
    }

    const partMatch = line.match(/^(?:participant|actor|entity)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i);
    if (partMatch) {
      const id = cleanLabel(partMatch[1], 40);
      const lbl = cleanLabel(partMatch[2] || partMatch[1], 60);
      nodeMap.set(id, lbl);
    }
  }

  return {
    format: 'mermaid',
    path: relPath,
    diagramType,
    nodes: Array.from(nodeMap.entries()).map(([id, label]) => ({ id, label })).slice(0, 40),
    edges: edges.slice(0, 40),
    fencedSource: String(redactSensitiveData(raw).redacted || '').trim().slice(0, 6000),
  };
}

/**
 * Parse .excalidraw JSON scene graphs locally.
 */
export function parseExcalidrawDiagram(relPath, content) {
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    return null;
  }
  const elements = Array.isArray(data?.elements) ? data.elements.filter((e) => e && !e.isDeleted) : [];
  if (!elements.length) return null;

  const byId = new Map(elements.map((e) => [e.id, e]));
  const boundTextByContainer = new Map();
  const frames = [];
  const nodes = [];
  const edges = [];

  for (const el of elements) {
    if (el.type === 'text' && el.containerId) {
      boundTextByContainer.set(el.containerId, cleanLabel(el.text));
    }
  }

  for (const el of elements) {
    if (el.type === 'frame') {
      frames.push(cleanLabel(el.name || el.id, 60));
    } else if (el.type === 'rectangle' || el.type === 'ellipse' || el.type === 'diamond') {
      const label = boundTextByContainer.get(el.id) || cleanLabel(el.name || el.id, 60);
      if (label) nodes.push({ id: cleanLabel(el.id, 30), label, kind: el.type });
    } else if (el.type === 'text' && !el.containerId) {
      const label = cleanLabel(el.text, 60);
      if (label) nodes.push({ id: cleanLabel(el.id, 30), label, kind: 'text' });
    } else if (el.type === 'arrow' || el.type === 'line') {
      const fromEl = el.startBinding?.elementId ? byId.get(el.startBinding.elementId) : null;
      const toEl = el.endBinding?.elementId ? byId.get(el.endBinding.elementId) : null;
      const from = fromEl ? (boundTextByContainer.get(fromEl.id) || cleanLabel(fromEl.id, 30)) : 'source';
      const to = toEl ? (boundTextByContainer.get(toEl.id) || cleanLabel(toEl.id, 30)) : 'target';
      const label = boundTextByContainer.get(el.id) || '';
      edges.push({ from, to, label });
    }
  }

  return {
    format: 'excalidraw',
    path: relPath,
    diagramType: 'topology',
    frames: frames.slice(0, 20),
    nodes: nodes.slice(0, 40),
    edges: edges.slice(0, 40),
  };
}

/**
 * Parse .drawio / mxGraph XML locally without external XML dependencies.
 */
export function parseDrawioDiagram(relPath, content) {
  const raw = String(content || '');
  if (!/<mxGraphModel\b|<mxfile\b|<mxCell\b/i.test(raw)) return null;

  const cellRe = /<mxCell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/mxCell>)/gi;
  const cells = [];
  let m;
  while ((m = cellRe.exec(raw)) !== null) {
    const attrs = m[1] || '';
    const getAttr = (name) => {
      const am = attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'));
      return am ? am[1] : '';
    };
    cells.push({
      id: getAttr('id'),
      value: cleanLabel(getAttr('value'), 60),
      vertex: getAttr('vertex') === '1',
      edge: getAttr('edge') === '1',
      source: getAttr('source'),
      target: getAttr('target'),
    });
  }

  const labelById = new Map(cells.filter((c) => c.id && c.value).map((c) => [c.id, c.value]));
  const nodes = cells
    .filter((c) => c.vertex && c.value)
    .map((c) => ({ id: cleanLabel(c.id, 30), label: c.value }))
    .slice(0, 40);
  const edges = cells
    .filter((c) => c.edge && (c.source || c.target))
    .map((c) => ({
      from: labelById.get(c.source) || cleanLabel(c.source || 'source', 30),
      to: labelById.get(c.target) || cleanLabel(c.target || 'target', 30),
      label: c.value,
    }))
    .slice(0, 40);

  return {
    format: 'drawio',
    path: relPath,
    diagramType: 'topology',
    nodes,
    edges,
  };
}

/**
 * Parse KiCad schematics/PCBs (.kicad_sch, .kicad_pcb, netlists) and BOM CSV/JSON locally.
 */
export function parseKicadOrBom(relPath, content, lowerName) {
  const raw = String(content || '');
  const components = [];
  const nets = new Set();

  if (lowerName.endsWith('.kicad_sch') || lowerName.endsWith('.kicad_pcb') || lowerName.endsWith('.net')) {
    // Extract symbol/footprint blocks with Reference + Value + Footprint
    const symRe = /\((?:symbol|footprint|comp)\b([\s\S]{0,1200}?)(?=\n\s*\((?:symbol|footprint|comp|wire|net)\b|$)/gi;
    let m;
    while ((m = symRe.exec(raw)) !== null) {
      const blk = m[1];
      const refM = blk.match(/\((?:property\s+"Reference"|fp_text\s+reference|ref)\s+"?([^"\s)]+)"?/i);
      const valM = blk.match(/\((?:property\s+"Value"|fp_text\s+value|value)\s+"?([^"\n)]+)"?/i);
      const fpM = blk.match(/\((?:property\s+"Footprint"|footprint)\s+"?([^"\n)]+)"?/i);
      if (refM) {
        components.push({
          ref: cleanLabel(refM[1], 24),
          value: cleanLabel(valM?.[1] || 'Unspecified', 40),
          footprint: cleanLabel(fpM?.[1] || '', 50),
          source: relPath,
        });
      }
    }
    const netRe = /\(net\s+(?:\d+\s+)?"?([^"\s)]+)"?/gi;
    let nm;
    while ((nm = netRe.exec(raw)) !== null) {
      const netName = cleanLabel(nm[1], 40);
      if (netName && !/^\d+$/.test(netName)) nets.add(netName);
    }
  } else if (lowerName === 'bom.csv' || (lowerName.endsWith('.csv') && lowerName.includes('bom'))) {
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
      const refIdx = headers.findIndex((h) => /ref|designator|part/.test(h));
      const valIdx = headers.findIndex((h) => /val|desc|mpn|comment/.test(h));
      const fpIdx = headers.findIndex((h) => /footprint|package/.test(h));
      for (const line of lines.slice(1, 51)) {
        const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const ref = refIdx >= 0 ? cols[refIdx] : cols[0];
        if (ref) {
          components.push({
            ref: cleanLabel(ref, 24),
            value: cleanLabel((valIdx >= 0 ? cols[valIdx] : cols[1]) || 'Unspecified', 40),
            footprint: cleanLabel((fpIdx >= 0 ? cols[fpIdx] : '') || '', 50),
            source: relPath,
          });
        }
      }
    }
  } else if (lowerName === 'bom.json') {
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.components) ? parsed.components : []);
      for (const item of list.slice(0, 50)) {
        const ref = item.ref || item.reference || item.designator || item.part;
        if (ref) {
          components.push({
            ref: cleanLabel(ref, 24),
            value: cleanLabel(item.value || item.mpn || item.description || 'Unspecified', 40),
            footprint: cleanLabel(item.footprint || item.package || '', 50),
            source: relPath,
          });
        }
      }
    } catch {}
  }

  return {
    path: relPath,
    components: components.slice(0, 40),
    nets: Array.from(nets).slice(0, 40),
  };
}

/**
 * Parse Cloudflare Wrangler, Terraform (.tf), and Docker Compose files locally.
 */
export function parseIaCConfig(relPath, content, lowerName) {
  const raw = String(content || '');
  const result = {
    path: relPath,
    provider: 'unknown',
    bindings: [],
    resources: [],
    services: [],
    routes: [],
    envKeys: [],
  };

  if (lowerName === 'wrangler.jsonc' || lowerName === 'wrangler.json') {
    result.provider = 'cloudflare-wrangler';
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    try {
      const cfg = JSON.parse(stripped);
      for (const kv of cfg.kv_namespaces || []) {
        if (kv?.binding) result.bindings.push(`KV:${cleanLabel(kv.binding, 40)}`);
      }
      for (const d1 of cfg.d1_databases || []) {
        if (d1?.binding) result.bindings.push(`D1:${cleanLabel(d1.binding, 40)}`);
      }
      for (const r2 of cfg.r2_buckets || []) {
        if (r2?.binding) result.bindings.push(`R2:${cleanLabel(r2.binding, 40)}`);
      }
      for (const dobj of cfg.durable_objects?.bindings || []) {
        if (dobj?.name) result.bindings.push(`DO:${cleanLabel(dobj.name, 40)}`);
      }
      for (const q of cfg.queues?.producers || []) {
        if (q?.binding) result.bindings.push(`Queue:${cleanLabel(q.binding, 40)}`);
      }
      for (const rt of cfg.routes || []) {
        const pat = typeof rt === 'string' ? rt : rt?.pattern;
        if (pat) result.routes.push(cleanLabel(pat, 80));
      }
      for (const cron of cfg.triggers?.crons || []) {
        result.resources.push(`Cron:${cleanLabel(cron, 40)}`);
      }
      for (const k of Object.keys(cfg.vars || {})) {
        result.envKeys.push(cleanLabel(k, 50));
      }
    } catch {}
    return result;
  }

  if (lowerName === 'wrangler.toml') {
    result.provider = 'cloudflare-wrangler';
    const bindRe = /\bbinding\s*=\s*["']([^"']+)["']/g;
    let m;
    while ((m = bindRe.exec(raw)) !== null) {
      result.bindings.push(cleanLabel(m[1], 40));
    }
    const routeRe = /\bpattern\s*=\s*["']([^"']+)["']/g;
    while ((m = routeRe.exec(raw)) !== null) {
      result.routes.push(cleanLabel(m[1], 80));
    }
    return result;
  }

  if (lowerName.endsWith('.tf')) {
    result.provider = 'terraform';
    const resRe = /resource\s+"([^"]+)"\s+"([^"]+)"/g;
    let m;
    while ((m = resRe.exec(raw)) !== null) {
      result.resources.push(`${cleanLabel(m[1], 40)}.${cleanLabel(m[2], 40)}`);
    }
    const modRe = /module\s+"([^"]+)"/g;
    while ((m = modRe.exec(raw)) !== null) {
      result.resources.push(`module.${cleanLabel(m[1], 40)}`);
    }
    const varRe = /variable\s+"([^"]+)"/g;
    while ((m = varRe.exec(raw)) !== null) {
      result.envKeys.push(cleanLabel(m[1], 50));
    }
    return result;
  }

  if (/^(?:docker-)?compose\.ya?ml$/.test(lowerName)) {
    result.provider = 'docker-compose';
    const lines = raw.split(/\r?\n/);
    let inServices = false;
    let serviceIndent = -1;
    for (const line of lines) {
      if (/^services:\s*$/.test(line.trim())) {
        inServices = true;
        serviceIndent = -1;
        continue;
      }
      if (/^[a-zA-Z0-9_-]+:\s*$/.test(line) && !/^services:/i.test(line)) {
        inServices = false;
      }
      if (inServices) {
        const m = line.match(/^(\s+)([a-zA-Z0-9_-]+):\s*$/);
        if (m) {
          if (serviceIndent === -1) serviceIndent = m[1].length;
          if (m[1].length === serviceIndent) {
            result.services.push(cleanLabel(m[2], 40));
          }
        }
        const envM = line.match(/^\s*-\s*([A-Z0-9_]+)=/);
        if (envM) result.envKeys.push(cleanLabel(envM[1], 50));
      }
    }
    return result;
  }

  return result;
}

/**
 * Parse Prisma & SQL DDL schemas for models, relations, indexes, and PII columns.
 */
export function parseSchemaDetails(relPath, content, lowerName) {
  const raw = String(content || '');
  const models = [];
  const piiColumns = [];
  const piiRe = /\b(email|phone|mobile|ssn|aadhaar|pan|dob|date_of_birth|password|token|secret|address)\b/i;

  if (lowerName.endsWith('.prisma')) {
    const modelRe = /model\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
    let m;
    while ((m = modelRe.exec(raw)) !== null) {
      const name = cleanLabel(m[1], 40);
      const body = m[2];
      const fields = [];
      const relations = [];
      for (const line of body.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith('//') || t.startsWith('@@')) continue;
        const fm = t.match(/^([A-Za-z0-9_]+)\s+([A-Za-z0-9_[\]?]+)/);
        if (fm) {
          fields.push(fm[1]);
          if (/@relation\b/.test(t)) relations.push(fm[2].replace(/[\[\]?]/g, ''));
          if (piiRe.test(fm[1])) piiColumns.push(`${name}.${fm[1]}`);
        }
      }
      models.push({ name, fields: fields.slice(0, 20), relations: Array.from(new Set(relations)), source: relPath });
    }
  } else if (lowerName.endsWith('.sql')) {
    const tblRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([A-Za-z0-9_.]+)[`"']?\s*\(([\s\S]*?)\);/gi;
    let m;
    while ((m = tblRe.exec(raw)) !== null) {
      const name = cleanLabel(m[1], 40);
      const body = m[2];
      const fields = [];
      const relations = [];
      for (const line of body.split(/\r?\n/)) {
        const t = line.trim().replace(/,$/, '');
        if (!t || /^(?:PRIMARY|FOREIGN|UNIQUE|CONSTRAINT|INDEX|KEY)\b/i.test(t)) {
          const fk = t.match(/REFERENCES\s+[`"']?([A-Za-z0-9_.]+)[`"']?/i);
          if (fk) relations.push(cleanLabel(fk[1], 40));
          continue;
        }
        const cm = t.match(/^[`"']?([A-Za-z0-9_]+)[`"']?\s+/);
        if (cm) {
          fields.push(cm[1]);
          if (piiRe.test(cm[1])) piiColumns.push(`${name}.${cm[1]}`);
        }
      }
      models.push({ name, fields: fields.slice(0, 20), relations: Array.from(new Set(relations)), source: relPath });
    }
  }

  return {
    models: models.slice(0, 40),
    piiColumns: Array.from(new Set(piiColumns)).slice(0, 40),
  };
}

/**
 * Parse PlantUML (.puml) and D2 (.d2) diagram files locally.
 */
export function parsePumlOrD2Diagram(relPath, content, lowerName) {
  const raw = String(content || '');
  const isPuml = lowerName.endsWith('.puml') || /@startuml\b/i.test(raw);
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nodeMap = new Map();
  const edges = [];

  for (const line of lines) {
    if (line.startsWith("'") || line.startsWith('#') || line.startsWith('@')) continue;
    // PlantUML: A -> B : label or A --> B
    // D2: a -> b: label or a <-> b
    const m = line.match(/^([A-Za-z0-9_."-]+)\s*(?:<--?>|--?>|->|\.\.>)\s*([A-Za-z0-9_."-]+)(?:\s*:\s*(.+))?$/);
    if (m) {
      const from = cleanLabel(m[1].replace(/^"|"$/g, ''), 40);
      const to = cleanLabel(m[2].replace(/^"|"$/g, ''), 40);
      const label = m[3] ? cleanLabel(m[3], 40) : '';
      edges.push({ from, to, label });
      if (!nodeMap.has(from)) nodeMap.set(from, from);
      if (!nodeMap.has(to)) nodeMap.set(to, to);
      continue;
    }
    const decl = line.match(/^(?:participant|component|node|actor|database|queue)\s+(?:"([^"]+)"|([A-Za-z0-9_.-]+))(?:\s+as\s+([A-Za-z0-9_.-]+))?/i);
    if (decl) {
      const id = cleanLabel(decl[3] || decl[2] || decl[1], 40);
      const lbl = cleanLabel(decl[1] || decl[2] || id, 60);
      nodeMap.set(id, lbl);
    }
  }

  return {
    format: isPuml ? 'plantuml' : 'd2',
    path: relPath,
    diagramType: isPuml ? 'sequence' : 'topology',
    nodes: Array.from(nodeMap.entries()).map(([id, label]) => ({ id, label })).slice(0, 40),
    edges: edges.slice(0, 40),
  };
}

/**
 * Parse GraphQL (.graphql/.gql) and gRPC Protobuf (.proto) contracts locally.
 */
export function parseProtocolContracts(relPath, content, lowerName) {
  const raw = String(content || '');
  const operations = [];
  const types = [];

  if (lowerName.endsWith('.graphql') || lowerName.endsWith('.gql')) {
    const typeRe = /\b(?:type|input|interface|enum)\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
    let m;
    while ((m = typeRe.exec(raw)) !== null) {
      const name = cleanLabel(m[1], 40);
      const body = m[2];
      if (name === 'Query' || name === 'Mutation' || name === 'Subscription') {
        for (const line of body.split(/\r?\n/)) {
          const t = line.trim();
          if (!t || t.startsWith('#')) continue;
          const fm = t.match(/^([A-Za-z0-9_]+)(?:\([^)]*\))?\s*:\s*([^\s#]+)/);
          if (fm) operations.push({ protocol: 'GraphQL', kind: name, name: fm[1], returns: cleanLabel(fm[2], 40), source: relPath });
        }
      } else {
        types.push({ name, protocol: 'GraphQL', source: relPath });
      }
    }
  } else if (lowerName.endsWith('.proto')) {
    const svcRe = /\bservice\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
    let m;
    while ((m = svcRe.exec(raw)) !== null) {
      const svc = cleanLabel(m[1], 40);
      const rpcRe = /\brpc\s+([A-Za-z0-9_]+)\s*\(([^)]+)\)\s*returns\s*\(([^)]+)\)/g;
      let rm;
      while ((rm = rpcRe.exec(m[2])) !== null) {
        operations.push({
          protocol: 'gRPC',
          kind: svc,
          name: cleanLabel(rm[1], 40),
          returns: `${cleanLabel(rm[2], 30)} -> ${cleanLabel(rm[3], 30)}`,
          source: relPath,
        });
      }
    }
    const msgRe = /\bmessage\s+([A-Za-z0-9_]+)\s*\{/g;
    let mm;
    while ((mm = msgRe.exec(raw)) !== null) {
      types.push({ name: cleanLabel(mm[1], 40), protocol: 'gRPC', source: relPath });
    }
  }

  return {
    operations: operations.slice(0, 40),
    types: types.slice(0, 40),
  };
}
