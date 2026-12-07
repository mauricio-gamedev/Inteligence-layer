const VAGUE_TERMS = [
  { term: "fast", pattern: /\b(?:fast|quick|quickly|rapid|rapidly|rapido|rapida|rapidamente|veloz|velocidade)\b/, question: "Define a measurable latency, throughput, or completion-time target." },
  { term: "efficient", pattern: /\b(?:efficient|efficiency|eficiente|eficiencia)\b/, question: "Specify the resource or time budget that defines efficiency." },
  { term: "optimized", pattern: /\b(?:optimized|optimised|optimization|optimisation|otimizado|otimizada|otimizacao)\b/, question: "Name the bottleneck and the metric that must improve." },
  { term: "secure", pattern: /\b(?:secure|security|seguro|segura|seguranca)\b/, question: "State the threat, protected asset, and required security behavior." },
  { term: "reliable", pattern: /\b(?:reliable|reliability|confiavel|confiabilidade)\b/, question: "Define the failure conditions and acceptable error or recovery rate." },
  { term: "stable", pattern: /\b(?:stable|stability|estavel|estabilidade)\b/, question: "Define the observable failure or regression threshold." },
  { term: "easy", pattern: /\b(?:easy|easily|easier|facil|facilmente)\b/, question: "Describe the user task and the observable completion criteria." },
  { term: "intuitive", pattern: /\b(?:intuitive|intuitivo|intuitiva)\b/, question: "Describe the expected user flow and how successful completion is measured." },
  { term: "simple", pattern: /\b(?:simple|simpler|simples|simplificar)\b/, question: "Specify which steps, controls, or concepts must be reduced." },
  { term: "scalable", pattern: /\b(?:scalable|scalability|escalavel|escalabilidade)\b/, question: "Define expected load, growth, and the performance limit at that load." },
  { term: "robust", pattern: /\b(?:robust|robustez)\b/, question: "List the failure modes the system must tolerate and the expected recovery." },
  { term: "smooth", pattern: /\b(?:smooth|smoothly|fluido|fluida|fluidez|suave|suavidade)\b/, question: "Define the frame-time, latency, or interaction threshold that represents smooth behavior." },
  { term: "better", pattern: /\b(?:better|improve|improved|improvement|melhor|melhorar|melhoria|melhorado)\b/, question: "Name the baseline and the measurable result that must improve." },
  { term: "good", pattern: /\b(?:good|great|excelente|bom|boa|otimo|otima)\b/, question: "Replace the subjective quality label with an observable outcome." },
  { term: "seamless", pattern: /\b(?:seamless|seamlessly|transparente|sem interrupcao)\b/, question: "Specify which transition must occur and what interruption is acceptable." },
  { term: "complete", pattern: /\b(?:complete|fully|everything|all features|completo|completa|totalmente|tudo)\b/, question: "List the exact scope instead of using an unbounded completeness term." },
];

const OBSERVABLE_OUTCOME = /\b(?:show|shows|shown|display|displays|displayed|return|returns|returned|reject|rejects|rejected|persist|persists|persisted|save|saves|saved|load|loads|loaded|create|creates|created|update|updates|updated|delete|deletes|deleted|block|blocks|blocked|prevent|prevents|prevented|emit|emits|emitted|respond|responds|responded|allow|allows|allowed|deny|denies|denied|contain|contains|contained|remain|remains|remained|survive|survives|survived|appear|appears|appeared|include|includes|included|visible|available|supports|support|crash|crashes|fail|fails|failed|exibe|exibem|mostra|mostram|retorna|retornam|rejeita|persiste|salva|salvam|carrega|carregam|cria|criam|atualiza|atualizam|remove|removem|bloqueia|bloqueiam|impede|impedem|emite|emitem|responde|respondem|permite|permitem|nega|negam|contem|permanece|permanecem|sobrevive|sobrevivem|aparece|aparecem|inclui|incluem|suporta|suportam|visivel|disponivel|falha|falham|crasha|crasham)\b/;

const MEASUREMENT = /\b\d+(?:[.,]\d+)?\s*(?:%|ms|msec|milliseconds?|millisec(?:ond)?s?|s|sec(?:ond)?s?|minutes?|mins?|hours?|hrs?|fps|frames? per second|users?|requests?|records?|items?|mb|gb|kb)\b|\b(?:within|at least|at most|no more than|less than|greater than|maximum of|minimum of|up to|between|em ate|no maximo(?: de)?|no minimo(?: de)?|pelo menos|ate|entre)\s+\d+\b/;

const NEGATION = /\b(?:not|never|no|without|cannot|can't|mustn't|shouldn't|doesn't|don't|nao|nunca|sem)\b/;
const MODAL_AND_STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "to", "of", "for", "in", "on", "by", "with",
  "must", "mustnt", "should", "shouldnt", "shall", "will", "would", "could",
  "can", "cannot", "may", "might", "do", "does", "dont", "doesnt", "not",
  "never", "no", "without", "nao", "nunca", "sem", "deve", "devem",
  "deveria", "deverao", "pode", "podem", "um", "uma", "o", "os", "as",
  "que", "de", "da", "do", "das", "dos", "e", "para", "por", "com",
]);

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function fingerprint(value) {
  return normalizeText(value)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word && !MODAL_AND_STOP_WORDS.has(word))
    .join(" ");
}

function hasQuantifiedTarget(value) {
  return MEASUREMENT.test(normalizeText(value));
}

function inspectText(value, itemType, itemId, findings) {
  const normalized = normalizeText(value);
  const vagueMatches = VAGUE_TERMS
    .filter((item) => item.pattern.test(normalized))
    .map((item) => item);

  if (vagueMatches.length > 0 && !hasQuantifiedTarget(normalized)) {
    findings.push({
      code: "vague-language",
      severity: "medium",
      itemType,
      itemId,
      matchedTerms: [...new Set(vagueMatches.map((item) => item.term))],
      message: "This text uses subjective or unbounded quality language without a measurable target.",
      question: [...new Set(vagueMatches.map((item) => item.question))].join(" "),
    });
  }

  if (
    itemType === "acceptance-criterion"
    && !hasQuantifiedTarget(normalized)
    && !OBSERVABLE_OUTCOME.test(normalized)
  ) {
    findings.push({
      code: "criterion-not-verifiable",
      severity: "medium",
      itemType,
      itemId,
      matchedTerms: [],
      message: "The criterion does not contain a recognizable observable outcome or measurable threshold.",
      question: "What exact behavior, output, state, or measurable threshold will prove this criterion passed?",
    });
  }
}

function analyzeRequirementRelationships(requirements, criteria, findings) {
  const coveredIds = new Set();

  for (const criterion of criteria) {
    const references = criterion.coversRequirementIds ?? [];
    if (references.length === 0) {
      findings.push({
        code: "criterion-without-requirement-map",
        severity: "low",
        itemType: "acceptance-criterion",
        itemId: criterion.id,
        matchedTerms: [],
        message: "This acceptance criterion is not linked to a requirement.",
        question: "Should this criterion map to an existing requirement, or is a requirement missing?",
      });
    }

    for (const requirementId of references) {
      coveredIds.add(requirementId);
    }
  }

  const requirementIds = new Set(requirements.map((item) => item.id));
  for (const criterion of criteria) {
    for (const requirementId of criterion.coversRequirementIds ?? []) {
      if (!requirementIds.has(requirementId)) {
        findings.push({
          code: "invalid-criterion-reference",
          severity: "high",
          itemType: "acceptance-criterion",
          itemId: criterion.id,
          matchedTerms: [requirementId],
          message: "This criterion references a requirement ID that does not exist in the contract.",
          question: "Correct the requirement ID or add the missing requirement.",
        });
      }
    }
  }

  for (const requirement of requirements) {
    if (coveredIds.has(requirement.id)) continue;
    findings.push({
      code: "unmapped-requirement",
      severity: requirement.priority === "must" ? "high" : "medium",
      itemType: "requirement",
      itemId: requirement.id,
      matchedTerms: [],
      message: "No acceptance criterion references this requirement.",
      question: "Add a testable acceptance criterion that covers this requirement, or explicitly remove/defer it.",
    });
  }
}

function analyzeRequirementConflicts(requirements, findings) {
  const groups = new Map();

  for (const requirement of requirements) {
    const key = fingerprint(requirement.statement);
    if (key.split(" ").length < 3) continue;
    const group = groups.get(key) ?? [];
    group.push({
      id: requirement.id,
      negative: NEGATION.test(normalizeText(requirement.statement)),
    });
    groups.set(key, group);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const positive = group.filter((item) => !item.negative);
    const negative = group.filter((item) => item.negative);

    if (positive.length > 0 && negative.length > 0) {
      findings.push({
        code: "possible-contradictory-requirements",
        severity: "high",
        itemType: "requirements",
        itemId: null,
        relatedIds: group.map((item) => item.id),
        matchedTerms: [],
        message: "Requirements have the same normalized subject and action but opposite explicit polarity.",
        question: "Confirm which behavior is intended and update or remove the conflicting requirement.",
      });
    } else {
      findings.push({
        code: "possible-duplicate-requirements",
        severity: "low",
        itemType: "requirements",
        itemId: null,
        relatedIds: group.map((item) => item.id),
        matchedTerms: [],
        message: "Requirements appear equivalent after removing common modal and filler words.",
        question: "Confirm whether these requirements are duplicates or describe distinct cases that need separate wording.",
      });
    }
  }
}

export function analyzeRequirementQuality(contract) {
  const requirements = (contract?.requirements ?? []).map((item) => ({ ...item, priority: item.priority ?? "must" }));
  const criteria = contract?.acceptanceCriteria ?? [];
  const findings = [];

  if (contract?.goal) inspectText(contract.goal, "project-goal", "GOAL", findings);
  for (const requirement of requirements) {
    inspectText(requirement.statement, "requirement", requirement.id, findings);
  }
  for (const criterion of criteria) {
    inspectText(criterion.description, "acceptance-criterion", criterion.id, findings);
  }

  analyzeRequirementRelationships(requirements, criteria, findings);
  analyzeRequirementConflicts(requirements, findings);

  const severityRank = { critical: 4, high: 3, medium: 2, low: 1 };
  findings.sort((left, right) => severityRank[right.severity] - severityRank[left.severity]);

  const highRiskCount = findings.filter((item) => item.severity === "critical" || item.severity === "high").length;
  const mappedIds = new Set(criteria.flatMap((item) => item.coversRequirementIds ?? []));
  const readiness = highRiskCount > 0
    ? "NEEDS_REFINEMENT"
    : findings.length > 0
      ? "REVIEW_RECOMMENDED"
      : "NO_HEURISTIC_ISSUES";

  return {
    readiness,
    metrics: {
      requirementCount: requirements.length,
      acceptanceCriterionCount: criteria.length,
      mappedRequirementCount: requirements.filter((item) => mappedIds.has(item.id)).length,
      unmappedRequirementCount: requirements.filter((item) => !mappedIds.has(item.id)).length,
      findingCount: findings.length,
      highRiskCount,
    },
    findings,
    limitation: "Deterministic bilingual phrase and structure heuristics only. They can miss ambiguity, produce false positives, and do not understand domain semantics. A human must confirm the requirement wording and acceptance criteria.",
  };
}
