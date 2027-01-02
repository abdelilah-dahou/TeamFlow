"use client";

import React from "react";
import { cardInText, readDeployment, readPullRequest, readValidation } from "./card-data";
import { ValidationContractCard } from "./ValidationContractCard";
import { PullRequestCard } from "./PullRequestCard";
import { DeploymentStatusCard } from "./DeploymentStatusCard";

export interface GenerativeMessageRendererProps {
  content: string;
  /** The server says an agent wrote this text. Only then can the text hold cards. */
  writtenByAgent: boolean;
  /** Written by the server itself, never by a person. */
  metadata?: Record<string, unknown>;
  interactive?: boolean;
}

const CARD_BLOCK = /```json:teamflow-[\s\S]*?```/g;

export function GenerativeMessageRenderer({ content, writtenByAgent, metadata, interactive = true }: GenerativeMessageRendererProps) {
  const inText = (kind: Parameters<typeof cardInText>[1]) => (writtenByAgent ? cardInText(content, kind) : null);
  const validation = readValidation(metadata?.validation_contract ?? inText("validation"));
  const pullRequest = readPullRequest(metadata?.pull_request ?? inText("pr"));
  const deployment = readDeployment(metadata?.deployment ?? inText("deployment"));
  // What a person wrote shows as they wrote it.
  const text = writtenByAgent ? content.replace(CARD_BLOCK, "").trim() : content;

  return (
    <div className="space-y-3">
      <div className="text-xs text-ink leading-relaxed whitespace-pre-wrap">{text}</div>
      {validation && <ValidationContractCard contract={validation} interactive={interactive} />}
      {pullRequest && <PullRequestCard data={pullRequest} />}
      {deployment && <DeploymentStatusCard data={deployment} />}
    </div>
  );
}
