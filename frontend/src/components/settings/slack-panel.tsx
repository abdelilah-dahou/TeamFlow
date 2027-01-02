"use client";

import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/input";
import { apiErrorDetail, apiFetch } from "@/lib/api";
import { StatusDot } from "@/lib/ui";

interface SlackIntegrationResponse {
  webhook_configured?: boolean;
  default_channel?: string;
  devops_channel?: string;
  qa_channel?: string;
  seo_channel?: string;
  notify_on_ticket_assigned?: boolean;
  notify_on_deployment?: boolean;
  notify_on_qa_rejection?: boolean;
  notify_on_seo_drop?: boolean;
}

interface SlackTestResponse {
  ok: boolean;
  message?: string;
  detail?: string;
}

export function SlackPanel() {
  const [slackWebhook, setSlackWebhook] = useState("");
  const [slackWebhookConfigured, setSlackWebhookConfigured] = useState(false);
  const [slackDefaultChannel, setSlackDefaultChannel] = useState("#general");
  const [slackDevopsChannel, setSlackDevopsChannel] = useState("#devops");
  const [slackQaChannel, setSlackQaChannel] = useState("#qa");
  const [slackSeoChannel, setSlackSeoChannel] = useState("#seo");
  const [notifyTicket, setNotifyTicket] = useState(true);
  const [notifyDeploy, setNotifyDeploy] = useState(true);
  const [notifyQa, setNotifyQa] = useState(true);
  const [notifySeo, setNotifySeo] = useState(true);
  const [savingSlack, setSavingSlack] = useState(false);
  const [testingSlack, setTestingSlack] = useState(false);

  useEffect(() => {
    apiFetch<SlackIntegrationResponse>("/integrations/slack/")
      .then((data) => {
        if (data) {
          setSlackWebhookConfigured(Boolean(data.webhook_configured));
          if (data.default_channel) setSlackDefaultChannel(data.default_channel);
          if (data.devops_channel) setSlackDevopsChannel(data.devops_channel);
          if (data.qa_channel) setSlackQaChannel(data.qa_channel);
          if (data.seo_channel) setSlackSeoChannel(data.seo_channel);
          if (data.notify_on_ticket_assigned !== undefined) setNotifyTicket(data.notify_on_ticket_assigned);
          if (data.notify_on_deployment !== undefined) setNotifyDeploy(data.notify_on_deployment);
          if (data.notify_on_qa_rejection !== undefined) setNotifyQa(data.notify_on_qa_rejection);
          if (data.notify_on_seo_drop !== undefined) setNotifySeo(data.notify_on_seo_drop);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveSlack = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSlack(true);
    try {
      await apiFetch("/integrations/slack/connect/", {
        method: "POST",
        body: {
          ...(slackWebhook.trim() ? { webhook_url: slackWebhook.trim() } : {}),
          default_channel: slackDefaultChannel,
          devops_channel: slackDevopsChannel,
          qa_channel: slackQaChannel,
          seo_channel: slackSeoChannel,
          notify_on_ticket_assigned: notifyTicket,
          notify_on_deployment: notifyDeploy,
          notify_on_qa_rejection: notifyQa,
          notify_on_seo_drop: notifySeo,
          is_enabled: true,
        },
      });
      setSlackWebhookConfigured(Boolean(slackWebhook.trim()) || slackWebhookConfigured);
      setSlackWebhook("");
      toast.success("Slack settings saved");
    } catch (err) {
      toast.error(apiErrorDetail(err, "The Slack settings could not be saved."));
    } finally {
      setSavingSlack(false);
    }
  };

  const handleTestSlack = async () => {
    setTestingSlack(true);
    try {
      const res = await apiFetch<SlackTestResponse>("/integrations/slack/test/", { method: "POST" });
      if (res.ok) {
        toast.success("The test message is in Slack");
      } else {
        toast.error(res.detail || "Slack did not take the test message.");
      }
    } catch (err) {
      toast.error(apiErrorDetail(err, "The test message could not be sent."));
    } finally {
      setTestingSlack(false);
    }
  };

  const channels = [
    ["Everything else", slackDefaultChannel, setSlackDefaultChannel],
    ["Deployments", slackDevopsChannel, setSlackDevopsChannel],
    ["QA", slackQaChannel, setSlackQaChannel],
    ["SEO audits", slackSeoChannel, setSlackSeoChannel],
  ] as const;
  const triggers = [
    ["A ticket is assigned", notifyTicket, setNotifyTicket],
    ["Something is deployed", notifyDeploy, setNotifyDeploy],
    ["QA sends a ticket back", notifyQa, setNotifyQa],
    ["An SEO score drops", notifySeo, setNotifySeo],
  ] as const;

  return (
    <Panel
      title="Slack"
      description="Keeps the Slack address and the choices of this workspace. For now TeamFlow sends only the test message; the alerts below are not sent yet."
      aside={
        <StatusDot dot={slackWebhookConfigured ? "bg-success-text" : "bg-line-strong"} className="mt-1">
          {slackWebhookConfigured ? "Address saved" : "Not connected"}
        </StatusDot>
      }
    >
      <form onSubmit={handleSaveSlack} className="space-y-5">
        <Field
          label="Incoming webhook address"
          hint={
            slackWebhookConfigured
              ? "One is saved. Type a new one only to replace it."
              : "Slack gives you this address when you add an incoming webhook to your Slack app."
          }
        >
          <Input
            type="url"
            value={slackWebhook}
            onChange={(e) => setSlackWebhook(e.target.value)}
            placeholder={slackWebhookConfigured ? "Saved" : "https://hooks.slack.com/services/…"}
          />
        </Field>
        <fieldset>
          <legend className="mb-3 text-sm font-semibold text-ink">Which channel gets what</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {channels.map(([label, value, setValue]) => (
              <Field key={label} label={label}>
                <Input value={value} onChange={(e) => setValue(e.target.value)} />
              </Field>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold text-ink">When to send an alert</legend>
          <div className="grid sm:grid-cols-2 sm:gap-x-4">
            {triggers.map(([label, value, setValue]) => (
              <Checkbox key={label} label={label} checked={value} onChange={(e) => setValue(e.target.checked)} />
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2 border-t border-line pt-5">
          <Button type="submit" isLoading={savingSlack}>
            Save Slack settings
          </Button>
          <Button variant="secondary" onClick={handleTestSlack} isLoading={testingSlack} disabled={!slackWebhook.trim() && !slackWebhookConfigured}>
            <Send className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>Send a test message</span>
          </Button>
        </div>
      </form>
    </Panel>
  );
}
