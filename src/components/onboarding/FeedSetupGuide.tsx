import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { InfoHint } from "@/components/ui/editorial";
import { TopicAwareSourceManager } from "@/components/TopicAwareSourceManager";
import { PictureReferences } from "@/components/topics/PictureReferences";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { LookForPanel } from "@/components/settings/LookForPanel";
import { NewsValuesPanel } from "@/components/topics/NewsValuesPanel";
import { ContentVoiceSettings } from "@/components/ContentVoiceSettings";
import { TopicAutomationSettings } from "@/components/TopicAutomationSettings";
import { SourceScanLoop, ClippingStackLoop } from "@/components/onboarding/WaitingAnimations";
import { type IllustrationStyle } from "@/lib/constants/illustrationStyles";
import { cn } from "@/lib/utils";
import type { ManualGather } from '@/hooks/useManualGather';
import { SourceGatherTimes } from '@/components/sources/SourceGatherControl';
import { InlineError } from '@/components/ui/editorial';

export interface FeedSetupGuideTopic {
  id: string;
  name: string;
  slug: string;
  description?: string | undefined;
  topic_type: "regional" | "keyword";
  keywords?: string[] | undefined;
  region?: string | undefined;
  landmarks?: string[] | undefined;
  postcodes?: string[] | undefined;
  organizations?: string[] | undefined;
  default_tone?: "formal" | "conversational" | "engaging" | "satirical" | "rhyming_couplet" | undefined;
  default_writing_style?: "journalistic" | "educational" | "listicle" | "story_driven" | undefined;
  illustration_style?: IllustrationStyle | undefined;
  story_length?: string | undefined;
  story_adaptive_min_cards?: number | undefined;
  story_adaptive_max_cards?: number | undefined;
  audience_expertise?: "beginner" | "intermediate" | "expert" | undefined;
  house_style_notes?: string | null | undefined;
  house_style_examples?: string | null | undefined;
}

interface FeedSetupGuideProps {
  topic: FeedSetupGuideTopic;
  sourceCount: number;
  negativeKeywords: string[];
  competingRegions: string[];
  onNegativeKeywordsChange: (keywords: string[]) => void;
  onCompetingRegionsChange: (regions: string[]) => void;
  onTopicChange: (topic: any) => void;
  onUpdate: () => void;
  onGather: () => Promise<void | boolean> | void;
  gathering: boolean;
  manual?: ManualGather;
  onSkip: () => void;
}

const TOTAL_STEPS = 5;

export const storageKeyFor = (topicId: string) => `feed_setup_${topicId}`;

export const FeedSetupGuide = ({
  topic,
  sourceCount,
  negativeKeywords,
  competingRegions,
  onNegativeKeywordsChange,
  onCompetingRegionsChange,
  onTopicChange,
  onUpdate,
  onGather,
  gathering,
  manual,
  onSkip,
}: FeedSetupGuideProps) => {
  const storageKey = storageKeyFor(topic.id);
  const [step, setStep] = useState(1);
  const [automationMode, setAutomationMode] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.step === "number") setStep(Math.min(Math.max(parsed.step, 1), TOTAL_STEPS));
      }
    } catch {
      /* ignore */
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: number) => {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify({ step: next }));
      } catch {
        /* ignore */
      }
    },
    [storageKey]
  );

  const goTo = (next: number) => {
    const clamped = Math.min(Math.max(next, 1), TOTAL_STEPS);
    setStep(clamped);
    persist(clamped);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const finish = async () => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ step: TOTAL_STEPS, done: true }));
    } catch {
      /* ignore */
    }
    const accepted = await onGather();
    if (accepted !== false) setStarted(true);
  };

  const hasKeywords = (topic.keywords?.length || 0) > 0 || !!topic.region;

  const stepMeta = useMemo(
    () => [
      {
        title: "Add your sources",
        why: "Your feed only sees what your sources publish. Three to five good ones is plenty to start.",
      },
      {
        title: "Confirm what counts",
        why: "We use these to decide which stories belong in your feed and which get filtered out.",
      },
      {
        title: "Rule things out",
        why: "Stops near-miss stories from other places or subjects clogging your queue. You can skip this.",
      },
      {
        title: "Pick your voice",
        why: "Every story is summarised in this voice and illustrated in this style. You check it.",
      },
      {
        title: "Choose how stories publish",
        why: "You can change this any time in Settings.",
      },
    ],
    []
  );

  const current = stepMeta[step - 1];
  const canAdvance = step === 1 ? sourceCount > 0 : step === 2 ? hasKeywords : true;

  if (started) {
    return (
      <section className="max-w-2xl mx-auto py-12 text-center space-y-6" aria-live="polite">
        <ClippingStackLoop />
        <h2 className="text-2xl font-semibold text-foreground">Gathering your first stories</h2>
        <p className="text-muted-foreground">They'll reach your Desk in a few minutes.</p>
        {manual?.error && <InlineError message={manual.error} actionLabel="Refresh" onAction={manual.refresh} />}
        <Button onClick={onSkip}>Open the Desk</Button>
      </section>
    );
  }

  return (
    <section className="max-w-2xl mx-auto" aria-labelledby="setup-step-title">
      {/* Progress */}
      <div className="flex items-center gap-3 mb-6">
        <div className="flex-1 flex gap-1.5" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-1 flex-1 rounded-full transition-colors",
                i < step ? "bg-primary" : "bg-muted"
              )}
            />
          ))}
        </div>
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          Step {step} of {TOTAL_STEPS}
        </span>
      </div>

      <header className="mb-6 space-y-2">
        <p className="text-sm text-muted-foreground">Set up {topic.name}</p>
        <div className="flex items-center gap-1.5">
          <h2 id="setup-step-title" className="text-2xl font-semibold text-foreground">
            {current!.title}
          </h2>
          <InfoHint label="Why this step">{current!.why}</InfoHint>
        </div>
      </header>

      <div className="space-y-6">
        {step === 1 && (
          <div className="space-y-4">
            {sourceCount === 0 && (
              <div className="py-2">
                <SourceScanLoop className="w-28 h-28" />
              </div>
            )}
            <TopicAwareSourceManager
              selectedTopicId={topic.id}
              onSourcesChange={onUpdate}
              topicName={topic.name}
              description={topic.description || ""}
              keywords={topic.keywords || []}
              topicType={topic.topic_type}
              region={topic.region}
              articleCount={0}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-8">
            <LookForPanel
              show="more"
              topicId={topic.id}
              keywords={topic.keywords || []}
              negativeKeywords={negativeKeywords}
              setupState={(topic as any).coverage_setup_state || {}}
              onChange={(patch) => {
                if (patch.negative_keywords) onNegativeKeywordsChange(patch.negative_keywords);
                onTopicChange(patch as never);
              }}
            />
            {topic.topic_type === "regional" && (
              <PictureReferences
                topicId={topic.id}
                topicName={topic.name}
                region={topic.region}
                landmarks={topic.landmarks || []}
                descriptions={(topic as any).landmark_descriptions || {}}
                photos={(topic as any).landmark_reference_images || {}}
                setupState={(topic as any).landmark_setup_state || {}}
                illustrationStyle={topic.illustration_style}
                onIllustrationStyleChange={async (style) => {
                  onTopicChange({ illustration_style: style } as never);
                  const { error } = await supabase
                    .from('topics')
                    .update({ illustration_style: style, updated_at: new Date().toISOString() } as never)
                    .eq('id', topic.id);
                  if (error) toast({ title: 'Could not save the picture style', description: error.message, variant: 'destructive' });
                }}
                onChange={(patch) => onTopicChange(patch as never)}
              />
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <LookForPanel
              show="less"
              topicId={topic.id}
              keywords={topic.keywords || []}
              negativeKeywords={negativeKeywords}
              setupState={(topic as any).coverage_setup_state || {}}
              onChange={(patch) => {
                if (patch.negative_keywords) onNegativeKeywordsChange(patch.negative_keywords);
                onTopicChange(patch as never);
              }}
            />
            {topic.topic_type === "regional" && (
              <NewsValuesPanel
                topicId={topic.id}
                region={topic.region}
                landmarks={topic.landmarks}
                postcodes={topic.postcodes}
                organizations={topic.organizations}
                localityStrength={(topic as any).locality_strength}
                nearbyPlaces={(topic as any).nearby_places}
                bigStoryOverride={(topic as any).big_story_override}
              />
            )}
          </div>
        )}

        {step === 4 && (
          <ContentVoiceSettings
            topicId={topic.id}
            topicName={topic.name}
            topicType={topic.topic_type}
            region={topic.region}
            currentStoryLength={topic.story_length}
            currentAdaptiveMinCards={topic.story_adaptive_min_cards}
            currentAdaptiveMaxCards={topic.story_adaptive_max_cards}
            currentExpertise={topic.audience_expertise}
            currentTone={topic.default_tone}
            currentWritingStyle={topic.default_writing_style}
            currentHouseStyleNotes={topic.house_style_notes}
            currentHouseStyleExamples={topic.house_style_examples}
            onUpdate={onUpdate}
          />
        )}

        {step === 5 && (
          <TopicAutomationSettings topicId={topic.id} onModeChange={setAutomationMode} />
        )}
      </div>

      {/* Nav */}
      <div className="flex items-center justify-between mt-8 pt-4 border-t border-border/40">
        <Button variant="ghost" size="sm" onClick={onSkip}>
          Skip setup
        </Button>
        <div className="flex items-center gap-2">
          {step > 1 && (
            <Button variant="outline" size="sm" onClick={() => goTo(step - 1)}>
              <ArrowLeft className="w-4 h-4 mr-1.5" /> Back
            </Button>
          )}
          {step < TOTAL_STEPS ? (
            <Button size="sm" onClick={() => goTo(step + 1)} disabled={!canAdvance}>
              {step === 3 && negativeKeywords.length === 0 && competingRegions.length === 0
                ? "Skip for now"
                : "Continue"}{" "}
              <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          ) : (
            <div className="flex items-center gap-1"><Button size="sm" onClick={finish} disabled={gathering || !automationMode || (manual && !manual.canGather)}>
              {gathering ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : null}
              Gather first stories
            </Button>{manual && <SourceGatherTimes manual={manual} lastGatheredAt={manual.status?.last_gathered_at ?? null} />}</div>
          )}
        </div>
      </div>

      {manual?.error && <InlineError message={manual.error} actionLabel="Refresh" onAction={manual.refresh} />}

      {step === 1 && sourceCount === 0 && (
        <p className="mt-3 text-sm text-muted-foreground text-right">Add a source first.</p>
      )}
      {step === 2 && !hasKeywords && (
        <p className="mt-3 text-sm text-muted-foreground text-right">Add a word first.</p>
      )}
    </section>
  );
};