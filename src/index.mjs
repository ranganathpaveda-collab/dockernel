/**
 * DocKernel — Standalone Engine & Avana Integration Contract
 *
 * Designed to run independently in staging OR be wired into Avana Nanban later
 * as a decoupled Studio module without touching Avana's core domain.
 */
import { scanWorkspace, loadDocosIndex, saveDocosIndex } from './engine/scanner.mjs';
import { searchWorkspace } from './engine/search.mjs';
import { hybridSearchWorkspace, embedTextLocal } from './engine/vector-rag.mjs';
import { handleMcpRequest, startMcpStdioServer } from './engine/mcp-server.mjs';
import { generateDocumentation, patchDriftedDocs, getIndustryPresets } from './engine/generator.mjs';
import { verifyEndpoint } from './engine/runner.mjs';
import { crawlUiWalkthrough } from './engine/ui-crawler.mjs';
import { runCliVerification } from './engine/cli-runner.mjs';
import { getGitDriftReport, generateCiWorkflow } from './engine/git-diff.mjs';
import { exportAllFormats } from './engine/exporter.mjs';
import { buildPortalSyncPayloads, pushToConfluence, pushToNotion } from './engine/publisher.mjs';
import { lintDocumentation } from './engine/compliance-linter.mjs';
import { ingestLegacySops } from './engine/sop-ingestor.mjs';
import { verifyCodeReferences } from './engine/snippet-verifier.mjs';
import { runVersionedRelease, rollbackRelease } from './engine/release-manager.mjs';
import { recommendGuides } from './engine/guide-advisor.mjs';
import { loadOrgPolicy, saveOrgPolicy } from './engine/policy-engine.mjs';
import { markDocReviewed, getDocsReviewStatus, getAuditLog } from './engine/governance.mjs';
import { deliverClientRelease } from './engine/delivery.mjs';
import { exportDocxManual } from './engine/docx-exporter.mjs';
import { translateDocumentation, SUPPORTED_LANGUAGES } from './engine/translator.mjs';
import { redactSensitiveData } from './engine/redactor.mjs';
import { autoHealEndpoint } from './engine/auto-heal.mjs';
import { runPrDiffToDocAgent } from './engine/pr-agent.mjs';
import { runDocCopilot } from './engine/copilot.mjs';
import { createDocosInspector, probeInspector } from './sdk/docos-inspector.mjs';
import { createStudioServer } from './server.mjs';
import {
  getDashboardState,
  createInviteLink,
  listInvites,
  revokeRelease,
  recordPortalView,
  INVITE_ROLES,
} from './engine/dashboard.mjs';
import {
  configurePublishSchedule,
  getOrgBillingAndGst,
  saveGstProfile,
  listClientInvoices,
  createClientInvoice,
  markClientInvoicePaid,
  ROLE_WORKSPACES,
} from './engine/billing-ledger.mjs';
import {
  addSignerApproval,
  getRequiredSignersForDoc,
  requestDocChanges,
  listChangeRequests,
  getDiffPreview,
  revokeInvite,
  acceptInviteToken,
  getPortalConfig,
  savePortalConfig,
  acceptClientDeliverable,
  submitClientFeedback,
  getClientFeedback,
  recordDocEngagement,
  generateGstTaxInvoiceHtml,
  listClientRetainers,
  createClientRetainer,
  sendRetainerReminder,
  listWorkspaces,
  createWorkspace,
  saveOrgLogo,
  imbibeOrgLogoInDocs,
} from './engine/enterprise-suite.mjs';
import { getRegionalComplianceProfile, REGIONAL_PROFILES } from './engine/regional-compliance.mjs';
import { listVideoGuides, saveProductVideoGuide, generateSignedAttestation } from './engine/video-guides.mjs';
import { getLearningProfile, recordWorkPattern, summarizeLearning, runAutoUpgradeAndLearn, maybeRunBackgroundAutoUpgrade } from './engine/learning-engine.mjs';

export {
  scanWorkspace,
  loadDocosIndex,
  saveDocosIndex,
  searchWorkspace,
  hybridSearchWorkspace,
  embedTextLocal,
  handleMcpRequest,
  startMcpStdioServer,
  generateDocumentation,
  patchDriftedDocs,
  getIndustryPresets,
  verifyEndpoint,
  crawlUiWalkthrough,
  runCliVerification,
  getGitDriftReport,
  generateCiWorkflow,
  exportAllFormats,
  buildPortalSyncPayloads,
  pushToConfluence,
  pushToNotion,
  lintDocumentation,
  ingestLegacySops,
  verifyCodeReferences,
  runVersionedRelease,
  rollbackRelease,
  recommendGuides,
  loadOrgPolicy,
  saveOrgPolicy,
  markDocReviewed,
  getDocsReviewStatus,
  getAuditLog,
  deliverClientRelease,
  exportDocxManual,
  translateDocumentation,
  SUPPORTED_LANGUAGES,
  redactSensitiveData,
  autoHealEndpoint,
  runPrDiffToDocAgent,
  runDocCopilot,
  createDocosInspector,
  probeInspector,
  createStudioServer,
  getDashboardState,
  createInviteLink,
  listInvites,
  revokeRelease,
  recordPortalView,
  INVITE_ROLES,
  configurePublishSchedule,
  getOrgBillingAndGst,
  saveGstProfile,
  listClientInvoices,
  createClientInvoice,
  markClientInvoicePaid,
  ROLE_WORKSPACES,
  addSignerApproval,
  getRequiredSignersForDoc,
  requestDocChanges,
  listChangeRequests,
  getDiffPreview,
  revokeInvite,
  acceptInviteToken,
  getPortalConfig,
  savePortalConfig,
  acceptClientDeliverable,
  submitClientFeedback,
  getClientFeedback,
  recordDocEngagement,
  generateGstTaxInvoiceHtml,
  listClientRetainers,
  createClientRetainer,
  sendRetainerReminder,
  listWorkspaces,
  createWorkspace,
  saveOrgLogo,
  imbibeOrgLogoInDocs,
  getRegionalComplianceProfile,
  REGIONAL_PROFILES,
  listVideoGuides,
  saveProductVideoGuide,
  generateSignedAttestation,
  getLearningProfile,
  recordWorkPattern,
  summarizeLearning,
  runAutoUpgradeAndLearn,
  maybeRunBackgroundAutoUpgrade,
};

/**
 * Create a bound DocKernel engine instance for a target workspace.
 * Ready to be mounted into Avana Studio or run standalone.
 * @param {string} rootDir
 */
export function createDocOsEngine(rootDir) {
  return {
    rootDir,
    scan: (opts) => scanWorkspace(rootDir, opts),
    search: (query, limit) => hybridSearchWorkspace(rootDir, query, limit),
    generate: async (opts) => {
      const scan = await scanWorkspace(rootDir);
      return generateDocumentation(scan, opts);
    },
    patchDrift: async (opts) => {
      const scan = await scanWorkspace(rootDir);
      return patchDriftedDocs(scan, opts);
    },
    verifyApi: (opts) => verifyEndpoint({ ...opts, rootDir }),
    crawlUi: (opts) => crawlUiWalkthrough({ ...opts, rootDir }),
    runCli: (command, timeoutMs) => runCliVerification({ command, cwd: rootDir, timeoutMs }),
    gitDrift: () => getGitDriftReport(rootDir),
    lint: (preset) => lintDocumentation(rootDir, preset),
    verifyCodeRefs: () => verifyCodeReferences(rootDir),
    ingestSops: () => ingestLegacySops(rootDir),
    release: (opts) => runVersionedRelease(rootDir, opts),
    rollback: (targetVersion, actor) => rollbackRelease(rootDir, targetVersion, actor),
    recommend: async (preset) => recommendGuides(await scanWorkspace(rootDir), preset),
    getPolicy: () => loadOrgPolicy(rootDir),
    setPolicy: (patch) => saveOrgPolicy(rootDir, patch),
    markReviewed: (opts) => markDocReviewed({ ...opts, rootDir }),
    reviewStatus: () => getDocsReviewStatus(rootDir),
    auditLog: () => getAuditLog(rootDir),
    deliver: (opts) => deliverClientRelease({ ...opts, rootDir }),
    exportDocx: () => exportDocxManual(rootDir),
    translate: (languages, opts) => translateDocumentation({ ...opts, rootDir, languages }),
    autoHeal: (opts) => autoHealEndpoint({ ...opts, rootDir }),
    prSync: (opts) => runPrDiffToDocAgent(rootDir, opts),
    copilot: (opts) => runDocCopilot(opts),
    exportAll: () => exportAllFormats(rootDir),
    buildSyncPayloads: () => buildPortalSyncPayloads(rootDir),
    pushConfluence: (opts) => pushToConfluence({ ...opts, rootDir }),
    pushNotion: (opts) => pushToNotion({ ...opts, rootDir }),
  };
}
