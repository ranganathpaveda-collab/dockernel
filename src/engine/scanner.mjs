import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildSearchIndex } from './search.mjs';
import { buildVectorIndex } from './vector-rag.mjs';
import { ingestLegacySops } from './sop-ingestor.mjs';
import {
  parseMermaidDiagram,
  parseExcalidrawDiagram,
  parseDrawioDiagram,
  parsePumlOrD2Diagram,
  parseProtocolContracts,
  parseKicadOrBom,
  parseIaCConfig,
  parseSchemaDetails,
} from './multimodal-parsers.mjs';

const DEFAULT_EXCLUDES = new Set([
  'node_modules',
  '.git',
  '.next',
  '.vinext',
  '.docos',
  'dist',
  'build',
  'out',
  'coverage',
  '.cache',
  '__pycache__',
  '.venv',
  'venv',
  'target',
]);

const SECRET_FILE_PATTERNS = [
  /^\.env/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /credentials\.json$/i,
  /secrets?\.(json|ya?ml)$/i,
];

const HARDWARE_EXTENSIONS = new Set([
  '.c', '.cpp', '.cc', '.h', '.hpp', '.ino', '.dts', '.dtsi', '.overlay',
  '.kicad_sch', '.kicad_pcb', '.net',
]);

const DIAGRAM_EXTENSIONS = new Set([
  '.mmd', '.mermaid', '.excalidraw', '.drawio', '.puml', '.d2',
]);

const IAC_EXTENSIONS = new Set(['.tf']);

const IAC_FILENAMES = new Set([
  'wrangler.jsonc', 'wrangler.json', 'wrangler.toml',
  'docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml',
]);

const CODE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.go', '.rs', '.java', '.cs', '.rb', '.php',
  '.sql', '.prisma', '.graphql', '.gql', '.proto',
  ...HARDWARE_EXTENSIONS,
]);

const HARDWARE_FILENAMES = new Set([
  'platformio.ini',
  'cmakelists.txt',
  'kconfig',
  'bom.csv',
  'calibration.json',
  'calibration.yaml',
  'calibration.yml',
]);

const DOC_EXTENSIONS = new Set(['.md', '.mdx', '.txt', '.rst']);
const SPEC_FILENAMES = new Set(['openapi.json', 'openapi.yaml', 'openapi.yml', 'swagger.json', 'swagger.yaml']);

export function hashContent(content) {
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
}

function isExcludedSecret(fileName) {
  return SECRET_FILE_PATTERNS.some((re) => re.test(fileName));
}

/**
 * Deep structural extractor: routes, exports, Python/Go symbols, JSDoc summaries, SQL/Prisma columns, OpenAPI paths.
 */
function extractSignals(relPath, content, lowerName) {
  const routes = [];
  const exportsList = [];
  const tables = [];
  const symbols = [];
  const envVars = [];
  const errorSignals = [];
  const piiFields = [];
  const outboundDomains = [];
  let match;

  // Express / Fastify / Hono routes (including multi-line calls)
  const expressRouteRe = /\b(?:app|router|server)\.(get|post|put|patch|delete|options)\(\s*['"`]([^'"`]+)['"`]/gi;
  while ((match = expressRouteRe.exec(content)) !== null) {
    routes.push({ method: match[1].toUpperCase(), path: match[2], source: relPath });
  }

  // Express chained router.route('/path').get(...).post(...)
  const chainedRouteRe = /\b(?:app|router)\.route\(\s*['"`]([^'"`]+)['"`]\s*\)([\s\S]{0,400}?)(?=;|\n\s*(?:app|router)\.|$)/gi;
  while ((match = chainedRouteRe.exec(content)) !== null) {
    const basePath = match[1];
    const chainBody = match[2];
    const methodRe = /\.(get|post|put|patch|delete|options)\(/gi;
    let mMatch;
    while ((mMatch = methodRe.exec(chainBody)) !== null) {
      routes.push({ method: mMatch[1].toUpperCase(), path: basePath, source: relPath });
    }
  }

  // NestJS / TypeScript decorators (@Controller('prefix') + @Get('sub'))
  const controllerMatch = content.match(/@Controller\(\s*['"`]([^'"`]+)['"`]\s*\)/);
  const ctrlPrefix = controllerMatch ? ('/' + controllerMatch[1].replace(/^\/+|\/+$/g, '')) : '';
  const nestRouteRe = /@(Get|Post|Put|Patch|Delete|Options)\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/g;
  while ((match = nestRouteRe.exec(content)) !== null) {
    const sub = match[2] ? ('/' + match[2].replace(/^\/+/, '')) : '';
    const fullRoutePath = (ctrlPrefix + sub) || '/';
    routes.push({ method: match[1].toUpperCase(), path: fullRoutePath, source: relPath });
  }

  // Go Gin / Echo / Fiber / net/http routes
  const goRouteRe = /\b(?:r|e|app|router|mux|group)\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete|HandleFunc)\(\s*["'`]([^"'`]+)["'`]/g;
  while ((match = goRouteRe.exec(content)) !== null) {
    const m = match[1].toUpperCase() === 'HANDLEFUNC' ? 'GET' : match[1].toUpperCase();
    routes.push({ method: m, path: match[2], source: relPath });
  }

  // Next.js App Router
  if (/(^|[\\/])route\.(ts|js|mjs)$/i.test(relPath)) {
    const nextMethodRe = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
    const normalizedPath = '/' + relPath
      .replace(/\\/g, '/')
      .replace(/^app\//, '')
      .replace(/\/route\.(ts|js|mjs)$/i, '');
    while ((match = nextMethodRe.exec(content)) !== null) {
      routes.push({ method: match[1], path: normalizedPath, source: relPath });
    }
  }

  // Python FastAPI / Flask
  const pyRouteRe = /@(?:app|router|bp)\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)['"]/gi;
  while ((match = pyRouteRe.exec(content)) !== null) {
    const method = match[1].toLowerCase() === 'route' ? 'GET' : match[1].toUpperCase();
    routes.push({ method, path: match[2], source: relPath });
  }

  // OpenAPI JSON spec routes
  if (lowerName === 'openapi.json' || lowerName === 'swagger.json') {
    try {
      const spec = JSON.parse(content);
      if (spec.paths && typeof spec.paths === 'object') {
        for (const [p, methods] of Object.entries(spec.paths)) {
          for (const [m, op] of Object.entries(methods || {})) {
            if (!['get', 'post', 'put', 'patch', 'delete'].includes(m.toLowerCase())) continue;
            const reqFields = [];
            for (const param of op?.parameters || []) {
              if (param?.name) reqFields.push({ name: param.name, type: param.schema?.type || 'string', required: Boolean(param.required), description: param.description || `${param.in || 'query'} parameter` });
            }
            const bodySchema = op?.requestBody?.content?.['application/json']?.schema;
            const reqSet = new Set(Array.isArray(bodySchema?.required) ? bodySchema.required : []);
            for (const [fn, fs] of Object.entries(bodySchema?.properties || {})) {
              reqFields.push({ name: fn, type: fs?.type || 'string', required: reqSet.has(fn), description: fs?.description || '' });
            }
            const responses = Object.entries(op?.responses || {}).map(([st, rv]) => ({ status: st, description: rv?.description || 'Response' }));
            routes.push({ method: m.toUpperCase(), path: p, source: relPath, summary: op?.summary || '', requestFields: reqFields, responses });
          }
        }
      }
    } catch {
      // ignore malformed json
    }
  }

  // OpenAPI YAML spec routes (lightweight indentation-aware parser)
  if (lowerName === 'openapi.yaml' || lowerName === 'openapi.yml' || lowerName === 'swagger.yaml') {
    const lines = content.split(/\r?\n/);
    let inPaths = false;
    let currentPath = null;
    let currentRoute = null;
    let inProps = false;
    let propIndent = 0;
    let curProp = null;
    let inResponses = false;
    let curRespStatus = null;

    for (const line of lines) {
      if (/^paths:\s*$/.test(line)) {
        inPaths = true;
        continue;
      }
      if (inPaths && /^[a-z0-9_-]+:/i.test(line) && !line.startsWith(' ')) {
        inPaths = false;
        currentPath = null;
        currentRoute = null;
      }
      if (!inPaths) continue;

      const pathMatch = line.match(/^\s{2}(\/[^:\s]+):\s*$/);
      if (pathMatch) {
        currentPath = pathMatch[1];
        currentRoute = null;
        inProps = false;
        inResponses = false;
        continue;
      }
      const methodMatch = currentPath && line.match(/^\s{4}(get|post|put|patch|delete|options):\s*$/i);
      if (methodMatch) {
        currentRoute = { method: methodMatch[1].toUpperCase(), path: currentPath, source: relPath, summary: '', requestFields: [], responses: [] };
        routes.push(currentRoute);
        inProps = false;
        inResponses = false;
        curProp = null;
        continue;
      }
      if (!currentRoute) continue;

      const sumMatch = line.match(/^\s{6}summary:\s*(.+)$/);
      if (sumMatch) {
        currentRoute.summary = sumMatch[1].replace(/^['"]|['"]$/g, '').trim();
        continue;
      }
      if (/^\s{6}responses:\s*$/.test(line)) {
        inResponses = true;
        inProps = false;
        continue;
      }
      if (inResponses) {
        const stMatch = line.match(/^\s{8}['"]?(\d{3})['"]?:\s*$/);
        if (stMatch) {
          curRespStatus = stMatch[1];
          continue;
        }
        const rDesc = curRespStatus && line.match(/^\s{10}description:\s*(.+)$/);
        if (rDesc) {
          currentRoute.responses.push({ status: curRespStatus, description: rDesc[1].replace(/^['"]|['"]$/g, '').trim() });
          curRespStatus = null;
          continue;
        }
      }
      const propsHdr = line.match(/^(\s+)properties:\s*$/);
      if (propsHdr) {
        inProps = true;
        inResponses = false;
        propIndent = propsHdr[1].length + 2;
        curProp = null;
        continue;
      }
      if (inProps) {
        const indent = line.match(/^(\s*)/)[1].length;
        if (indent < propIndent && line.trim()) {
          inProps = false;
          curProp = null;
          continue;
        }
        const propNameMatch = indent === propIndent && line.trim().match(/^([A-Za-z0-9_]+):\s*$/);
        if (propNameMatch) {
          curProp = { name: propNameMatch[1], type: 'string', required: false, description: '' };
          currentRoute.requestFields.push(curProp);
          continue;
        }
        if (curProp && indent > propIndent) {
          const tMatch = line.trim().match(/^type:\s*(.+)$/);
          if (tMatch) curProp.type = tMatch[1].replace(/^['"]|['"]$/g, '').trim();
          const dMatch = line.trim().match(/^description:\s*(.+)$/);
          if (dMatch) curProp.description = dMatch[1].replace(/^['"]|['"]$/g, '').trim();
        }
      }
    }
  }

  // JS/TS exports
  const exportRe = /export\s+(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z0-9_]+)/g;
  while ((match = exportRe.exec(content)) !== null) {
    exportsList.push(match[1]);
    symbols.push({ kind: 'export', name: match[1] });
  }

  // Python defs/classes
  if (relPath.endsWith('.py')) {
    const pySymRe = /^(?:async\s+)?(?:def|class)\s+([A-Za-z0-9_]+)/gm;
    while ((match = pySymRe.exec(content)) !== null) {
      symbols.push({ kind: 'python', name: match[1] });
    }
  }

  // Go funcs/structs
  if (relPath.endsWith('.go')) {
    const goSymRe = /^(?:func|type)\s+(?:\([^)]+\)\s*)?([A-Za-z0-9_]+)/gm;
    while ((match = goSymRe.exec(content)) !== null) {
      symbols.push({ kind: 'go', name: match[1] });
    }
  }

  // SQL CREATE TABLE / Prisma model
  const sqlTableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([A-Za-z0-9_]+)[`"']?/gi;
  while ((match = sqlTableRe.exec(content)) !== null) {
    tables.push(match[1]);
  }
  const prismaModelRe = /^\s*model\s+([A-Za-z0-9_]+)\s*\{/gm;
  while ((match = prismaModelRe.exec(content)) !== null) {
    tables.push(match[1]);
  }

  // Env variable names (names only, never values)
  const envRe = /\bprocess\.env\.([A-Z0-9_]+)\b/g;
  while ((match = envRe.exec(content)) !== null) {
    envVars.push(match[1]);
  }

  // Error / HTTP status signals for Troubleshooting Guide
  const httpErrRe = /\.status\(\s*(4\d{2}|5\d{2})\s*\)|throw\s+new\s+Error\(\s*['"`]([^'"`]{3,80})['"`]/g;
  while ((match = httpErrRe.exec(content)) !== null) {
    errorSignals.push({
      source: relPath,
      code: match[1] || 'ERR',
      message: match[2] || `HTTP ${match[1]}`,
    });
  }

  // PII / sensitive field names for Privacy & Data Governance
  const piiRe = /\b(email|phone|mobile|address|dob|date_of_birth|ssn|aadhaar|pan_number|password|token|ip_address|credit_card)\b/gi;
  while ((match = piiRe.exec(content)) !== null) {
    piiFields.push(match[1].toLowerCase());
  }

  // Outbound external API hosts (subprocessors)
  const urlRe = /https:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi;
  while ((match = urlRe.exec(content)) !== null) {
    const host = match[1].toLowerCase();
    if (!host.includes('localhost') && !host.includes('127.0.0.1') && !host.includes('example.com')) {
      outboundDomains.push(host);
    }
  }

  // Hardware / Embedded / IoT signals (pinouts, protocols, voltage limits, firmware configs)
  const pinouts = [];
  const protocols = [];
  const voltageSpecs = [];
  const ext = path.extname(lowerName || relPath).toLowerCase();
  const isHardwareArtifact = HARDWARE_EXTENSIONS.has(ext) || HARDWARE_FILENAMES.has(lowerName);

  if (isHardwareArtifact || /\b(?:gpio|pinout|modbus|mqtt|canbus|ble|uart|i2c|spi|rs485)\b/i.test(content)) {
    const pinRe = /#define\s+([A-Z0-9_]*?(?:PIN|GPIO|LED|RELAY|ADC|PWM|SDA|SCL|MOSI|MISO|SCK|TX|RX|CS|RST)[A-Z0-9_]*)\s+([^\s/]+)/g;
    while ((match = pinRe.exec(content)) !== null) {
      pinouts.push({ name: match[1], value: match[2], source: relPath });
    }
    const protoRe = /\b(MQTT|Modbus|CAN|BLE|UART|I2C|SPI|RS485|RS232|LoRa|Zigbee|OTA)\b/gi;
    while ((match = protoRe.exec(content)) !== null) {
      protocols.push(match[1].toUpperCase());
    }
    const voltRe = /\b(\d+(?:\.\d+)?\s*(?:VDC|VAC|V|mA|A|W))\b/g;
    while ((match = voltRe.exec(content)) !== null) {
      voltageSpecs.push(match[1]);
    }
  }

  return {
    routes,
    exports: exportsList,
    tables,
    symbols,
    envVars,
    errorSignals,
    piiFields,
    outboundDomains,
    hardware: {
      isHardwareArtifact,
      pinouts: pinouts.slice(0, 30),
      protocols: Array.from(new Set(protocols)),
      voltageSpecs: Array.from(new Set(voltageSpecs)).slice(0, 15),
    },
  };
}

export async function loadDocosIndex(rootDir) {
  const indexPath = path.join(rootDir, '.docos', 'index.json');
  try {
    const raw = await fs.readFile(indexPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { version: 1, lastGeneratedAt: null, files: {}, verifications: {} };
  }
}

export async function saveDocosIndex(rootDir, indexData) {
  const docosDir = path.join(rootDir, '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  await fs.writeFile(path.join(docosDir, 'index.json'), JSON.stringify(indexData, null, 2), 'utf8');
}

export async function loadScanCache(rootDir) {
  try {
    const cachePath = path.join(rootDir, '.docos', 'scan-cache.json');
    const raw = await fs.readFile(cachePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.files === 'object' ? parsed : { version: 1, files: {} };
  } catch {
    return { version: 1, files: {} };
  }
}

export async function saveScanCache(rootDir, cacheData) {
  try {
    const docosDir = path.join(rootDir, '.docos');
    await fs.mkdir(docosDir, { recursive: true });
    await fs.writeFile(path.join(docosDir, 'scan-cache.json'), JSON.stringify(cacheData), 'utf8');
  } catch {
    // ignore in read-only environments
  }
}

export async function scanWorkspace(rootDir, options = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const readOnly = Boolean(options.readOnly);
  const cacheRoot = options.cacheDir ? path.resolve(options.cacheDir) : resolvedRoot;
  const maxFiles = options.maxFiles ?? 15000;
  const previousIndex = await loadDocosIndex(readOnly && !options.cacheDir ? resolvedRoot : cacheRoot);
  const scanCache = options.noCache ? { version: 1, files: {} } : await loadScanCache(cacheRoot);
  const nextScanCache = { version: 1, files: {} };
  let cacheHits = 0;
  let cacheMisses = 0;

  const sourceFiles = [];
  const docFiles = [];
  const specFiles = [];
  const allRoutes = [];
  const allTables = [];
  const allEnvVars = new Set();
  const allErrorSignals = [];
  const allPiiFields = new Set();
  const allOutboundDomains = new Set();
  const firmwareFiles = [];
  const allPinouts = [];
  const allProtocols = new Set();
  const allVoltageSpecs = new Set();
  const diagrams = [];
  const cadAssets = [];
  const iacConfigs = [];
  const schemaModels = [];
  const protocolOperations = [];
  const languages = new Set();
  const searchableDocs = [];

  async function walk(currentDir) {
    if (sourceFiles.length + docFiles.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (sourceFiles.length + docFiles.length >= maxFiles) break;
      const name = entry.name;
      if (DEFAULT_EXCLUDES.has(name) || isExcludedSecret(name)) continue;

      const fullPath = path.join(currentDir, name);
      const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');

      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;

      const ext = path.extname(name).toLowerCase();
      const lowerName = name.toLowerCase();

      if (SPEC_FILENAMES.has(lowerName)) {
        specFiles.push(relPath);
      }

      if (DOC_EXTENSIONS.has(ext) && (relPath.startsWith('docs/') || relPath.startsWith('sops/') || lowerName === 'readme.md')) {
        docFiles.push(relPath);
        try {
          const docContent = await fs.readFile(fullPath, 'utf8');
          searchableDocs.push({
            path: relPath,
            type: 'doc',
            title: path.basename(relPath),
            content: docContent.slice(0, 8000),
          });
        } catch {
          // ignore
        }
        continue;
      }

      const isDiagramFile = DIAGRAM_EXTENSIONS.has(ext) || (ext === '.xml' && lowerName.includes('drawio'));
      const isKicadOrBom = ext === '.kicad_sch' || ext === '.kicad_pcb' || ext === '.net' || lowerName === 'bom.csv' || lowerName === 'bom.json';
      const isIacFile = IAC_EXTENSIONS.has(ext) || IAC_FILENAMES.has(lowerName);

      if (isDiagramFile || isKicadOrBom || isIacFile) {
        try {
          const stat = await fs.stat(fullPath);
          if (stat.size <= 1024 * 1024) {
            const rawContent = await fs.readFile(fullPath, 'utf8');
            if (isDiagramFile) {
              let parsed = null;
              if (ext === '.mmd' || ext === '.mermaid') parsed = parseMermaidDiagram(relPath, rawContent);
              else if (ext === '.excalidraw') parsed = parseExcalidrawDiagram(relPath, rawContent);
              else if (ext === '.puml' || ext === '.d2') parsed = parsePumlOrD2Diagram(relPath, rawContent, lowerName);
              else parsed = parseDrawioDiagram(relPath, rawContent);
              if (parsed) diagrams.push(parsed);
            } else if (isKicadOrBom) {
              const cad = parseKicadOrBom(relPath, rawContent, lowerName);
              if (cad && (cad.components.length || cad.nets.length)) {
                cadAssets.push(cad);
                firmwareFiles.push(relPath);
              }
            } else if (isIacFile) {
              const iac = parseIaCConfig(relPath, rawContent, lowerName);
              if (iac) {
                iacConfigs.push(iac);
                for (const k of iac.envKeys || []) allEnvVars.add(k);
              }
            }
          }
        } catch {}
        if (!CODE_EXTENSIONS.has(ext) && !HARDWARE_FILENAMES.has(lowerName)) continue;
      }

      if (!CODE_EXTENSIONS.has(ext) && lowerName !== 'package.json' && !SPEC_FILENAMES.has(lowerName) && !HARDWARE_FILENAMES.has(lowerName)) continue;

      let stat;
      try {
        stat = await fs.stat(fullPath);
      } catch {
        continue;
      }
      if (stat.size > 512 * 1024) continue;

      if (ext === '.ts' || ext === '.tsx') languages.add('TypeScript');
      else if (ext === '.js' || ext === '.jsx' || ext === '.mjs') languages.add('JavaScript');
      else if (ext === '.py') languages.add('Python');
      else if (ext === '.go') languages.add('Go');
      else if (ext === '.rs') languages.add('Rust');
      else if (ext === '.sql' || ext === '.prisma') languages.add('SQL/Database');
      else if (ext === '.c') languages.add('C');
      else if (ext === '.cpp' || ext === '.cc' || ext === '.h' || ext === '.hpp') languages.add('C/C++');
      else if (ext === '.ino') languages.add('Arduino/C++');

      let hash;
      let signals;
      let searchSnippet;
      const cachedFile = scanCache.files?.[relPath];
      if (cachedFile && cachedFile.mtimeMs === stat.mtimeMs && cachedFile.size === stat.size && cachedFile.signals) {
        cacheHits++;
        hash = cachedFile.hash;
        signals = cachedFile.signals;
        searchSnippet = cachedFile.searchSnippet || '';
      } else {
        cacheMisses++;
        let content = '';
        try {
          content = await fs.readFile(fullPath, 'utf8');
        } catch {
          continue;
        }
        hash = hashContent(content);
        signals = extractSignals(relPath, content, lowerName);
        if (ext === '.prisma' || ext === '.sql') {
          const schemaInfo = parseSchemaDetails(relPath, content, lowerName);
          signals.schemaInfo = schemaInfo;
        } else if (ext === '.graphql' || ext === '.gql' || ext === '.proto') {
          signals.protocolInfo = parseProtocolContracts(relPath, content, lowerName);
        }
        searchSnippet = `${signals.exports.join(' ')} ${signals.routes.map((r) => `${r.method} ${r.path}`).join(' ')} ${content.slice(0, 4000)}`;
      }

      nextScanCache.files[relPath] = {
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        hash,
        signals,
        searchSnippet,
      };

      allRoutes.push(...signals.routes);
      allTables.push(...signals.tables);
      for (const v of signals.envVars) allEnvVars.add(v);
      allErrorSignals.push(...signals.errorSignals);
      for (const p of signals.piiFields) allPiiFields.add(p);
      for (const d of signals.outboundDomains) allOutboundDomains.add(d);
      if (signals.hardware?.isHardwareArtifact) firmwareFiles.push(relPath);
      if (Array.isArray(signals.hardware?.pinouts)) allPinouts.push(...signals.hardware.pinouts);
      if (Array.isArray(signals.hardware?.protocols)) {
        for (const pr of signals.hardware.protocols) allProtocols.add(pr);
      }
      if (Array.isArray(signals.hardware?.voltageSpecs)) {
        for (const vs of signals.hardware.voltageSpecs) allVoltageSpecs.add(vs);
      }
      if (signals.schemaInfo?.models?.length) {
        schemaModels.push(...signals.schemaInfo.models);
      }
      if (signals.schemaInfo?.piiColumns?.length) {
        for (const col of signals.schemaInfo.piiColumns) allPiiFields.add(col);
      }
      if (signals.protocolInfo?.operations?.length) {
        protocolOperations.push(...signals.protocolInfo.operations);
      }

      const prevRecord = previousIndex.files?.[relPath];
      let status = 'undocumented';
      if (prevRecord) {
        status = prevRecord.hash === hash ? 'verified' : 'drifted';
      }

      sourceFiles.push({
        path: relPath,
        ext,
        bytes: stat.size,
        hash,
        status,
        routes: signals.routes,
        exports: signals.exports.slice(0, 20),
        tables: signals.tables,
        symbols: signals.symbols.slice(0, 30),
      });

      searchableDocs.push({
        path: relPath,
        type: 'source',
        title: relPath,
        content: searchSnippet,
      });
    }
  }

  await walk(resolvedRoot);
  if (!readOnly || options.cacheDir) {
    await saveScanCache(cacheRoot, nextScanCache);
  }
  const legacySops = await ingestLegacySops(resolvedRoot);
  for (const sop of legacySops) {
    searchableDocs.push({
      path: sop.relPath,
      type: 'sop',
      title: sop.title,
      content: sop.content,
    });
  }
  if (!readOnly || options.cacheDir) {
    await buildSearchIndex(cacheRoot, searchableDocs);
    await buildVectorIndex(cacheRoot, searchableDocs);
  }

  const summary = {
    totalSourceFiles: sourceFiles.length,
    verifiedCount: sourceFiles.filter((f) => f.status === 'verified').length,
    driftedCount: sourceFiles.filter((f) => f.status === 'drifted').length,
    undocumentedCount: sourceFiles.filter((f) => f.status === 'undocumented').length,
    routeCount: allRoutes.length,
    tableCount: allTables.length,
    docFileCount: docFiles.length,
    sopFileCount: legacySops.length,
    cacheHits,
    cacheMisses,
  };

  return {
    rootDir: resolvedRoot,
    projectName: path.basename(resolvedRoot),
    scannedAt: new Date().toISOString(),
    languages: Array.from(languages),
    summary,
    sourceFiles,
    docFiles,
    sopFiles: legacySops.map((s) => s.relPath),
    specFiles,
    routes: allRoutes,
    tables: Array.from(new Set(allTables)),
    envVars: Array.from(allEnvVars),
    errorSignals: allErrorSignals.slice(0, 50),
    piiFields: Array.from(allPiiFields),
    outboundDomains: Array.from(allOutboundDomains),
    hardwareSignals: {
      isHardwareRepo: firmwareFiles.length > 0 || allPinouts.length > 0 || allProtocols.size >= 2 || cadAssets.length > 0,
      firmwareFiles: firmwareFiles.slice(0, 50),
      pinouts: allPinouts.slice(0, 50),
      protocols: Array.from(allProtocols),
      voltageSpecs: Array.from(allVoltageSpecs).slice(0, 20),
    },
    diagrams: diagrams.slice(0, 30),
    cadAssets: cadAssets.slice(0, 20),
    iacConfigs: iacConfigs.slice(0, 20),
    schemaModels: schemaModels.slice(0, 40),
    protocolOperations: protocolOperations.slice(0, 40),
    verifications: previousIndex.verifications ?? {},
  };
}
