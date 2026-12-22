/// <reference types="@astrojs/cloudflare" />

declare namespace App {
  interface Locals {
    runtime: {
      env: Env;
      ctx: ExecutionContext;
      cf: RequestInfoCF;
    };
  }
}

interface RequestInfoCF {
  country?: string;
  [key: string]: unknown;
}

interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  ASSETS: Fetcher;
  PAYPAL_ENV: 'sandbox' | 'live';
  PAYPAL_CLIENT_ID: string;
  PAYPAL_CLIENT_SECRET: string;
  PAYPAL_WEBHOOK_ID: string;
}
