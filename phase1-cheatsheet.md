# Phase 1 Cheatsheet — Static Frontend on AWS

## Architecture Overview

```
User → CloudFront (CDN/HTTPS) → S3 (private bucket) ← CDK deploys frontend/dist/
                                                         via a helper Lambda
```

Everything is defined in `infra/lib/infra-stack.ts` — no console clicking.

---

## AWS Services in Use

### S3 (Simple Storage Service)

- Object storage — stores files (HTML, CSS, JS, images) as "objects" in "buckets"
- Our bucket is **private** (`BlockPublicAccess.BLOCK_ALL`) — users never hit S3 directly
- CloudFront accesses it via **Origin Access Control (OAC)** — a signed policy that proves the request came from your distribution
- `removalPolicy: DESTROY` + `autoDeleteObjects: true` means `cdk destroy` cleans up everything (don't do this in production)
- **Free tier:** 5 GB storage, 20,000 GET requests, 2,000 PUT requests/month for 12 months

### CloudFront

- AWS's CDN — caches your site at 400+ edge locations worldwide
- Handles **HTTPS termination** so you never deal with certs on S3
- `ViewerProtocolPolicy.REDIRECT_TO_HTTPS` — forces all HTTP traffic to HTTPS
- `CachePolicy.CACHING_OPTIMIZED` — long TTLs for static assets, CloudFront serves from cache instead of hitting S3 every time
- **Error responses mapping 403/404 → index.html** — this is critical for SPAs. When a user refreshes on `/dashboard`, S3 has no file at that path and returns 403. CloudFront catches it and serves `index.html`, then React Router handles the route client-side
- **Invalidation** — when you redeploy, `BucketDeployment` sends `/*` invalidation so CloudFront drops its cache and serves fresh files
- **Free tier:** 1 TB data transfer out, 10,000,000 HTTP/HTTPS requests/month (always free, not just 12 months)

### CloudFormation

- AWS's infrastructure provisioning engine — you describe resources in a template, it creates/updates/deletes them
- **You never write CloudFormation directly** — CDK generates it for you
- Every `cdk deploy` creates or updates a CloudFormation "stack" — a group of related resources
- If a deploy fails halfway, CloudFormation **rolls back** automatically
- `cdk synth` outputs the raw CloudFormation template if you ever want to inspect it

### IAM (Identity and Access Management)

- Controls **who can do what** on AWS
- CDK auto-generates least-privilege **roles** and **policies** behind the scenes:
  - CloudFront gets a policy to read from your S3 bucket (via OAC)
  - The BucketDeployment Lambda gets a role to write to S3 and invalidate CloudFront
- Your `aws configure` credentials are an IAM user's **access key** — this is how the CLI proves who you are
- **Key concepts:**
  - **User** — a person or service with long-lived credentials
  - **Role** — temporary credentials that a service assumes (preferred over users for AWS services)
  - **Policy** — a JSON document that says "allow/deny these actions on these resources"

### Lambda (used internally by CDK)

- Serverless compute — you upload code, AWS runs it on demand, you pay per invocation
- CDK's `BucketDeployment` spins up a Lambda behind the scenes to copy your `dist/` files into S3
- This is NOT your application Lambda — those come in Phase 2
- **Free tier:** 1M requests + 400,000 GB-seconds of compute/month (always free)

---

## CDK Concepts

### What CDK Is

- **Infrastructure as Code (IaC)** framework — define AWS resources in TypeScript
- Compiles to CloudFormation under the hood
- `aws-cdk-lib` contains "constructs" for every AWS service

### Key Files

| File | Purpose |
|---|---|
| `infra/bin/infra.ts` | Entry point — creates the CDK app and stack |
| `infra/lib/infra-stack.ts` | Stack definition — all your resources live here |
| `infra/cdk.json` | Tells CDK how to run your app |

### Construct Levels

- **L1 (Cfn*)** — 1:1 mapping to CloudFormation resources. Verbose, full control
- **L2 (e.g. `s3.Bucket`)** — opinionated defaults, helper methods. This is what we use
- **L3 (Patterns)** — multi-resource abstractions (e.g. `LambdaRestApi` creates API Gateway + Lambda together)

### CDK Context (`-c` flags)

- Pass runtime config without hardcoding: `npx cdk deploy -c domainName=myshort.link`
- Read it in code: `app.node.tryGetContext('domainName')`
- Great for values that differ between environments (dev/staging/prod)

---

## CLI Commands

### CDK

```bash
npx cdk bootstrap aws://ACCOUNT_ID/us-east-1   # One-time setup per account/region
npx cdk synth                                    # Generate CloudFormation (dry run)
npx cdk diff                                     # Preview changes before deploying
npx cdk deploy                                   # Deploy to AWS
npx cdk destroy                                  # Tear down all resources
```

### AWS CLI

```bash
aws configure                        # Set up credentials
aws sts get-caller-identity          # Verify who you're authenticated as
aws s3 ls                            # List your S3 buckets
aws cloudfront list-distributions    # List CloudFront distributions
aws route53 list-hosted-zones        # List Route 53 hosted zones
```

### Frontend

```bash
cd frontend
npm run dev       # Local dev server (Vite)
npm run build     # Production build → dist/
npm run preview   # Preview production build locally
```

---

## Key Design Decisions (and Why)

| Decision | Why |
|---|---|
| S3 is private, not public static hosting | OAC + CloudFront is the modern secure pattern. Public buckets are an anti-pattern |
| CloudFront forces HTTPS | No excuse for HTTP in 2026. Free with CloudFront |
| SPA error responses (403/404 → index.html) | Required for client-side routing. Without this, refreshing any non-root URL breaks |
| Stack pinned to `us-east-1` | CloudFront requires ACM certificates in us-east-1. No choice here |
| `DESTROY` removal policy | Learning project convenience. Production would use `RETAIN` |
| Domain config via CDK context | Keeps the stack reusable — works with or without a custom domain |

---

## How a Request Flows

1. User visits `https://d1234abc.cloudfront.net` (or your custom domain)
2. DNS resolves to the nearest CloudFront **edge location**
3. CloudFront checks its **cache** — if the file is cached, return it immediately
4. Cache miss → CloudFront sends a signed request to S3 via **OAC**
5. S3 returns the file → CloudFront caches it and serves it to the user
6. If the path doesn't exist in S3 (e.g. `/dashboard`), S3 returns 403
7. CloudFront's error response rule catches it → serves `index.html` with 200
8. React loads and handles the route client-side

---

## Cost (Free Tier)

| Service | Free Allowance | Period |
|---|---|---|
| S3 | 5 GB storage, 20K GETs | 12 months |
| CloudFront | 1 TB transfer, 10M requests | Always free |
| Lambda | 1M invocations, 400K GB-sec | Always free |
| Route 53 | $0.50/hosted zone/month (not free) | — |
| ACM Certificates | Free | Always |

For a learning project with low traffic, you'll stay well within free tier (except Route 53 if you add a domain).

---

## What's Next — Phase 2

- **Redirect Lambda** — receives `GET /:shortCode`, looks up the URL in DynamoDB, returns 301 redirect
- **Link CRUD Lambda** — create/read/update/delete short links
- **API Gateway** — routes HTTP requests to the right Lambda
- **DynamoDB** — stores short code → URL mappings + click events
