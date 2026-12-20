import React from 'react';
import { usePictureReferenceSize } from '@/hooks/usePictureReferenceSize';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ChevronDown, ImageIcon } from 'lucide-react';
import { ILLUSTRATION_STYLES, type IllustrationStyle } from '@/lib/constants/illustrationStyles';
import { pictureCredits, TIER_MODEL } from '@/lib/rateCard';
import { useFeedStyleCard } from '@/hooks/useFeedStyleCard';
import { cardHasReferences } from '@/lib/styleCard';

// MidJourney stays off. Its picture job is kept on the server but is not offered here.
export const ENABLE_MIDJOURNEY = false;

export interface ImageModel {
  id: string;
  name: string;
  credits: number;
  provider: string;
  description?: string | undefined;
  experimental?: boolean | undefined;
}

/** The two choices for a story picture, priced for this feed (reference pictures cost more to send). */
export function pictureChoices(references: boolean, satirical = false, smallerReferences = true): ImageModel[] {
  if (satirical) {
    return [{ id: 'gpt-image-2.5-sunburst-medium', name: 'Satirical cartoon', provider: 'openai', credits: pictureCredits({ tier: 'standard', references, smallerReferences, satirical: true }) }];
  }
  return [
    { id: TIER_MODEL.standard, name: 'Standard', provider: 'openai', credits: pictureCredits({ tier: 'standard', references, smallerReferences }) },
    { id: TIER_MODEL.premium, name: 'Premium', provider: 'openai', description: 'Finer detail', credits: pictureCredits({ tier: 'premium', references, smallerReferences }) },
  ];
}

interface ImageModelSelectorProps {
  onModelSelect: (model: ImageModel) => void;
  isGenerating?: boolean | undefined;
  hasExistingImage?: boolean | undefined;
  disabled?: boolean | undefined;
  size?: 'sm' | 'default' | undefined;
  variant?: 'default' | 'outline' | 'secondary' | 'destructive' | 'ghost' | 'link' | undefined;
  /** The feed, so the menu shows this feed's own prices. */
  topicId?: string | undefined;
  /** Used until the feed's style card has loaded. */
  illustrationStyle?: IllustrationStyle | undefined;
}

/** Story picture menu: Standard or Premium, in the feed's own style. Shown on /design. */
export const ImageModelSelector: React.FC<ImageModelSelectorProps> = ({
  onModelSelect,
  isGenerating = false,
  hasExistingImage = false,
  disabled = false,
  size = 'sm',
  variant = 'outline',
  topicId,
  illustrationStyle = ILLUSTRATION_STYLES.EDITORIAL_ILLUSTRATIVE,
}) => {
  const card = useFeedStyleCard(topicId, illustrationStyle);
  const referenceSize = usePictureReferenceSize();
  const choices = pictureChoices(cardHasReferences(card), card.style === ILLUSTRATION_STYLES.SATIRICAL, referenceSize.data);

  if (isGenerating) {
    return <span className="inline-flex min-h-9 items-center rounded-lg bg-muted px-3 text-sm text-muted-foreground" aria-live="polite">Making illustration…</span>;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size={size} variant={variant} disabled={disabled || referenceSize.isPending || referenceSize.isError} className="flex items-center gap-1">
          <ImageIcon className="h-4 w-4" aria-hidden="true" />
          {hasExistingImage ? 'New illustration' : 'Add illustration'}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={5} className="w-72">
        {choices.map((model) => (
          <DropdownMenuItem key={model.id} onClick={() => onModelSelect(model)} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 text-base">
            <span>
              {model.name}
              {model.description && <span className="ml-2 text-sm text-muted-foreground">{model.description}</span>}
            </span>
            <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">{model.credits} {model.credits === 1 ? 'credit' : 'credits'}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
