const math = require('mathjs');

const Node = require('../node');
const Status = require('../node/Status');

const arithmeticSearch = require('../simplifyExpression/arithmeticSearch');
const basicsSearch = require('../simplifyExpression/basicsSearch');
const breakUpNumeratorSearch = require('../simplifyExpression/breakUpNumeratorSearch');
const collectAndCombineSearch = require('../simplifyExpression/collectAndCombineSearch');
const distributeSearch = require('../simplifyExpression/distributeSearch');
const divisionSearch = require('../simplifyExpression/divisionSearch');
const fractionsSearch = require('../simplifyExpression/fractionsSearch');
const functionsSearch = require('../simplifyExpression/functionsSearch');
const multiplyFractionsSearch = require('../simplifyExpression/multiplyFractionsSearch');

const flattenOperands = require('../util/flattenOperands');
const print = require('../util/print');
const removeUnnecessaryParens = require('../util/removeUnnecessaryParens');

const SEARCHERS = [
  {name: 'basicsSearch', searcher: basicsSearch},
  {name: 'divisionSearch', searcher: divisionSearch},
  {name: 'fractionsSearch', searcher: fractionsSearch},
  {name: 'collectAndCombineSearch', searcher: collectAndCombineSearch},
  {name: 'arithmeticSearch', searcher: arithmeticSearch},
  {name: 'breakUpNumeratorSearch', searcher: breakUpNumeratorSearch},
  {name: 'multiplyFractionsSearch', searcher: multiplyFractionsSearch},
  {name: 'distributeSearch', searcher: distributeSearch},
  {name: 'functionsSearch', searcher: functionsSearch},
];

function normalizeExpressionString(expressionString) {
  try {
    const parsed = flattenOperands(math.parse(expressionString));
    return print.ascii(removeUnnecessaryParens(parsed, true));
  }
  catch (err) {
    return expressionString;
  }
}

function listApplicableTransforms(expressionString, selectionPath, options={}) {
  const domain = options.domain || 'simplify';
  const maxTransforms = options.maxTransforms || Infinity;
  const dedupe = options.dedupe || 'byId';
  const includeSubsteps = options.includeSubsteps !== false;

  if (domain !== 'simplify') {
    return [];
  }

  let rootNode;
  try {
    rootNode = math.parse(expressionString);
  }
  catch (err) {
    return [];
  }

  rootNode = flattenOperands(rootNode);
  rootNode = removeUnnecessaryParens(rootNode, true);

  const selectedNode = getNodeByPath(rootNode, selectionPath);
  if (!selectedNode) {
    return [];
  }

  const transforms = [];
  const seen = new Set();

  for (let i = 0; i < SEARCHERS.length; i++) {
    const searcherInfo = SEARCHERS[i];
    const localStatus = searcherInfo.searcher(selectedNode.cloneDeep());
    localStatus.newNode = flattenOperands(
      removeUnnecessaryParens(localStatus.newNode, true));

    if (!localStatus.hasChanged()) {
      continue;
    }

    const rootStatus = wrapStatusAtPath(rootNode, selectionPath, localStatus);
    const normalizedStatus = removeUnnecessaryParensInStep(rootStatus);
    if (!includeSubsteps) {
      normalizedStatus.substeps = [];
    }
    normalizedStatus.changedPaths = collectChangePaths(normalizedStatus.newNode);

    const signature = print.ascii(normalizedStatus.newNode);
    const id = `${searcherInfo.name}:${normalizedStatus.changeType}:` +
      `${hashString(signature)}`;
    const dedupeKey = dedupe === 'byNewNode' ? signature : id;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    transforms.push({
      id,
      title: normalizedStatus.changeType,
      changeType: normalizedStatus.changeType,
      searcher: searcherInfo.name,
      path: selectionPath,
      preview: normalizedStatus,
    });

    if (transforms.length >= maxTransforms) {
      break;
    }
  }

  return transforms;
}

function applyTransform(expressionString, selectionPath, transformId,
                        options={}) {
  const transforms = listApplicableTransforms(
    expressionString,
    selectionPath,
    options
  );
  const match = transforms.find(transform => transform.id === transformId);
  return match ? match.preview : null;
}

function getNodeByPath(node, path) {
  let current = node;
  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    if (step === 'args') {
      const index = path[i + 1];
      if (!Number.isInteger(index) || !current.args ||
          index < 0 || index >= current.args.length) {
        return null;
      }
      current = current.args[index];
      i++;
    }
    else if (step === 'content') {
      if (!current.content) {
        return null;
      }
      current = current.content;
    }
    else {
      return null;
    }
  }
  return current;
}

function wrapStatusAtPath(rootNode, path, localStatus) {
  if (path.length === 0) {
    return localStatus;
  }

  function wrap(node, pathIndex) {
    if (pathIndex >= path.length) {
      return localStatus;
    }

    const step = path[pathIndex];
    if (step === 'args') {
      const index = path[pathIndex + 1];
      const childStatus = wrap(node.args[index], pathIndex + 2);
      return Status.childChanged(node, childStatus, index);
    }
    else if (step === 'content') {
      const childStatus = wrap(node.content, pathIndex + 1);
      return Status.childChanged(node, childStatus);
    }

    throw Error('Invalid node path step: ' + step);
  }

  return wrap(rootNode, 0);
}

function removeUnnecessaryParensInStep(nodeStatus) {
  if (nodeStatus.substeps.length > 0) {
    nodeStatus.substeps.map(removeUnnecessaryParensInStep);
  }

  nodeStatus.oldNode = removeUnnecessaryParens(nodeStatus.oldNode, true);
  nodeStatus.newNode = removeUnnecessaryParens(nodeStatus.newNode, true);
  return nodeStatus;
}

function collectChangePaths(node, path=[], paths=[]) {
  if (node.changeGroup) {
    paths.push({path: path.slice(), groupId: node.changeGroup});
  }

  if (Node.Type.isOperator(node) || Node.Type.isFunction(node)) {
    node.args.forEach((arg, index) => {
      collectChangePaths(arg, path.concat(['args', index]), paths);
    });
  }
  else if (Node.Type.isParenthesis(node)) {
    collectChangePaths(node.content, path.concat(['content']), paths);
  }
  else if (Node.Type.isUnaryMinus(node)) {
    collectChangePaths(node.args[0], path.concat(['args', 0]), paths);
  }

  return paths;
}

function hashString(input) {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash) + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

module.exports = {
  applyTransform,
  listApplicableTransforms,
  normalizeExpressionString,
};
