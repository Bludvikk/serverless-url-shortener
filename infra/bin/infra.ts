#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { InfraStack } from '../lib/infra-stack';

const app = new cdk.App();

// Read optional custom domain config from CDK context:
//   npx cdk deploy -c domainName=myshort.link -c hostedZoneId=Z1234567890
const domainName = app.node.tryGetContext('domainName');
const hostedZoneId = app.node.tryGetContext('hostedZoneId');

new InfraStack(app, 'UrlShortenerStack', {
  // ACM certificates for CloudFront MUST be in us-east-1
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'us-east-1',
  },
  domainName,
  hostedZoneId,
});
