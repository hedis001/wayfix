// Object storage for screenshots, crops and HTML snapshots. Speaks only the S3 API, so the
// local server (RustFS) and production (Cloudflare R2) are interchangeable.
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type Storage = {
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  /** Returns null when the object does not exist. */
  get(key: string): Promise<{ body: Uint8Array; contentType: string | undefined } | null>;
};

export function createStorage(env: NodeJS.ProcessEnv = process.env): Storage {
  const bucket = env.S3_BUCKET ?? "wayfix";
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT ?? "http://localhost:9000",
    region: env.S3_REGION ?? "auto",
    // Path-style URLs work with RustFS, MinIO and R2 alike.
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY ?? "wayfix",
      secretAccessKey: env.S3_SECRET_KEY ?? "wayfix-dev-secret",
    },
  });

  return {
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },
    async get(key) {
      try {
        const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        if (!res.Body) return null;
        return { body: await res.Body.transformToByteArray(), contentType: res.ContentType };
      } catch (err) {
        if (err instanceof NoSuchKey) return null;
        throw err;
      }
    },
  };
}

/** Object keys, in one place so web and worker agree on the layout. */
export const keys = {
  screenshot: (auditId: string, pageId: string) =>
    `audits/${auditId}/pages/${pageId}/screenshot.jpg`,
  html: (auditId: string, pageId: string) => `audits/${auditId}/pages/${pageId}/page.html`,
  crop: (auditId: string, pageId: string, findingId: string) =>
    `audits/${auditId}/pages/${pageId}/crops/${findingId}.png`,
};
