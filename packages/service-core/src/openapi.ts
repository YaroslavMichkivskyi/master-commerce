import { STATUS_CODES } from 'node:http';
import { applyDecorators, type INestApplication } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiHeader,
  ApiResponse,
  DocumentBuilder,
  getSchemaPath,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { FieldErrorDto, PROBLEM_CONTENT_TYPE, ProblemDto } from '@master-commerce/dto';
import { AUTH_EXTENSION, type AuthRequirement } from './auth.js';

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

/** What the document says about the service. */
export interface DocsInfo {
  service: string;
  version: string;
  /** One line about the API. */
  description: string;
  /**
   * How a caller proves who it is on guarded endpoints: `user-headers` for a service
   * behind the gateway (the default), `bearer` for the gateway itself (ADR 0026).
   */
  userAuth?: 'user-headers' | 'bearer';
}

/**
 * Error answers of an endpoint, each with the shared problem schema (FR-050):
 * `@ApiProblemResponses(404, [503, 'catalog-service is unreachable'])`.
 */
export function ApiProblemResponses(...responses: (number | [number, string])[]) {
  return applyDecorators(
    ApiExtraModels(ProblemDto, FieldErrorDto),
    ...responses.map((r) => {
      const [status, description] = Array.isArray(r) ? r : [r, STATUS_CODES[r] ?? 'Error'];
      return ApiResponse({ status, description, content: problemContent() });
    }),
  );
}

function problemContent() {
  return { [PROBLEM_CONTENT_TYPE]: { schema: { $ref: getSchemaPath(ProblemDto) } } };
}

/**
 * A write that needs the version it is based on (`If-Match`): documents the header and
 * the answers of a conditional request — `404`, `412` stale, `428` missing.
 */
export function ApiVersionedWrite() {
  return applyDecorators(
    ApiHeader({
      name: 'If-Match',
      required: true,
      description: 'The `ETag` (version) you read, e.g. `"3"`',
    }),
    ApiProblemResponses(
      404,
      [412, 'It has changed since you read it'],
      [428, 'If-Match is missing'],
    ),
  );
}

/**
 * Builds the document of the app and serves it at `/docs` (Swagger UI) and `/docs-json`
 * (FR-050). Throws when an endpoint does not state its auth requirement (FR-051), so a
 * service with such an endpoint does not start.
 */
export function setupOpenApi(app: INestApplication, info: DocsInfo): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle(info.service)
    .setDescription(
      `${info.description}\n\nErrors are RFC 9457 problem details ` +
        `(\`${PROBLEM_CONTENT_TYPE}\`). Every response carries \`X-Request-Id\`; send one ` +
        'to correlate your logs with ours.',
    )
    .setVersion(info.version);
  if (info.userAuth === 'bearer') {
    config.addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'The access token' },
      SECURITY_SCHEME,
    );
  } else {
    config.addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-User-Id',
        description:
          'Set by api-gateway from the verified access token, with X-User-Role; never by a client',
      },
      SECURITY_SCHEME,
    );
  }
  const document = SwaggerModule.createDocument(app, config.build(), {
    extraModels: [ProblemDto, FieldErrorDto],
  });
  finishOperations(document);
  SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs-json' });
  return document;
}

const SECURITY_SCHEME = 'user';

/** The line each requirement adds to an operation's description. */
const AUTH_LINE: Record<string, string> = {
  public: '**Auth:** public, no credentials needed.',
  'signed-in': '**Auth:** a signed-in user.',
};

/**
 * Spells out the auth requirement of every operation (FR-051, ADR 0026), adds the `401` /
 * `403` answers of guarded ones and the `500` problem answer of all.
 */
function finishOperations(document: OpenAPIObject): void {
  const unmarked: string[] = [];
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const op = item[method];
      if (!op) continue;
      const requirement = (op as unknown as Record<string, unknown>)[AUTH_EXTENSION] as
        AuthRequirement | undefined;
      if (requirement === undefined) {
        unmarked.push(`${method.toUpperCase()} ${path}`);
        continue;
      }
      const line = AUTH_LINE[requirement] ?? `**Auth:** the \`${requirement.slice(5)}\` role.`;
      op.description = [op.description, line].filter(Boolean).join('\n\n');
      if (requirement === 'public') {
        op.security = [];
      } else {
        op.security = [{ [SECURITY_SCHEME]: [] }];
        op.responses['401'] ??= { description: 'Not signed in', content: problemContent() };
        if (requirement !== 'signed-in') {
          op.responses['403'] ??= {
            description: 'Signed in without the role',
            content: problemContent(),
          };
        }
      }
      op.responses['500'] ??= {
        description: 'Unexpected error; details are in the service log',
        content: problemContent(),
      };
    }
  }
  if (unmarked.length > 0) {
    throw new Error(
      'Endpoints without an auth requirement (mark them @Public(), @SignedIn() or ' +
        `@RequireRole()): ${unmarked.join(', ')}`,
    );
  }
}
