import { baseName, langOf, isCodeLang } from './lang.js';

const LOCKS = /^(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|deno\.lock|cargo\.lock|gemfile\.lock|poetry\.lock|uv\.lock|pdm\.lock|pipfile\.lock|composer\.lock|go\.sum|go\.work\.sum|mix\.lock|pubspec\.lock|podfile\.lock|flake\.lock|packages\.lock\.json|gradle\.lockfile|\.terraform\.lock\.hcl)$/;
const DEPS = /^(package\.json|requirements[\w.-]*\.(txt|in)|constraints\.txt|pyproject\.toml|setup\.(py|cfg)|pipfile|cargo\.toml|go\.mod|go\.work|gemfile|[\w.-]+\.gemspec|pom\.xml|build\.gradle(\.kts)?|libs\.versions\.toml|composer\.json|mix\.exs|pubspec\.yaml|podfile|deno\.jsonc?|pnpm-workspace\.yaml|directory\.packages\.props|[\w.-]+\.csproj)$/;
const ASSET = /\.(png|jpe?g|gif|webp|avif|ico|svg|bmp|tiff?|mp3|wav|ogg|m4a|flac|mp4|webm|mov|woff2?|ttf|otf|eot|pdf|zip|gz|tar|jar|wasm|glb|gltf|psd|sketch|fig|bin|onnx|dll|so|exe)$/;
const DOC = /\.(md|mdx|rst|txt|adoc|textile|1|3)$|^(license|licence|copying|authors|contributors|changelog|changes|readme|notice|maintainers|codeowners|security|code_of_conduct|history)(\.[a-z]+)?$/;

// code | test | docs | config | deps | ci | migration | asset | lock | generated
export function kindOf(path) {
  const p = `/${path.toLowerCase()}`;
  const b = baseName(p);
  if (LOCKS.test(b)) return 'lock';
  if (/\/(node_modules|vendor|vendored|third_party|3rdparty|bower_components|__generated__|generated)\//.test(p)
    || /\/(dist|\.next|\.yarn)\/|\.min\.(js|css)$|\.(js|css)\.map$|\.pb\.(go|cc|h)$|_pb2(_grpc)?\.pyi?$|\.(g|freezed)\.dart$|\.generated\.\w+$|[._-]gen\.(go|ts|js|rs)$|\.snap$/.test(p)
    || /\/db\/(schema\.rb|structure\.sql)$|\/[\w-]*openapi[\w.-]*\.(json|ya?ml)$|\/swagger\.(json|ya?ml)$/.test(p)) return 'generated';
  if (DEPS.test(b)) return 'deps';
  if (/\/\.github\/(workflows|actions)\/|\/\.gitlab-ci|\/\.circleci\/|\/\.buildkite\/|\/jenkinsfile$|\/\.travis\.yml$|\/azure-pipelines|\/\.drone\.yml$|\/action\.ya?ml$/.test(p)) return 'ci';
  if (/\/(tests?|__tests__|__mocks__|specs?|testdata|test_data|fixtures?|e2e|cypress|playwright|testing)\//.test(p)
    || /[._-](test|tests|spec|e2e|stories)\.[a-z]+$|\/test_[^/]*\.py$|\/conftest\.py$|(test|tests|testcase)\.(java|kt|cs|php|swift|scala)$/.test(p)) return 'test';
  if (ASSET.test(b)) return 'asset';
  if (/\/(migrations?|migrate|post_migrate|alembic|versions\/migrations)\//.test(p) && /\.(sql|rb|py|js|ts|php|go|cs|java|kt|exs?)$/.test(b) && !/\/(__init__\.py|env\.py|migrations\.go)$/.test(p)) return 'migration';
  if (DOC.test(b) || (/\/(docs?|documentation|man)\//.test(p) && !isCodeLang(langOf(path)))) return 'docs';
  if (isCodeLang(langOf(path)) || /\.(css|scss|less|html?|vue|svelte|erb|ejs|hbs|haml|slim|twig|liquid|graphql|proto|prisma)$/.test(b)) return 'code';
  return 'config';
}
export const NOT_REVIEWED = new Set(['docs', 'lock', 'generated', 'asset']);
export const isExample = (path) => /^(?:[^/]+\/){0,2}(?:examples?|samples?|demos?|playground)\//i.test(path);
