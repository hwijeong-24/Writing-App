interface HighlightedDraftProps {
  draft: string;
  highlightedSentence: string;
}

export function HighlightedDraft({
  draft,
  highlightedSentence,
}: HighlightedDraftProps) {
  if (!highlightedSentence || !draft.includes(highlightedSentence)) {
    return (
      <p className="text-[1.125rem] leading-[1.6] text-[#1F2937] whitespace-pre-wrap">
        {draft}
      </p>
    );
  }

  const index = draft.indexOf(highlightedSentence);
  const before = draft.slice(0, index);
  const after = draft.slice(index + highlightedSentence.length);

  return (
    <p className="text-[1.125rem] leading-[1.6] text-[#1F2937] whitespace-pre-wrap">
      {before}
      <mark className="bg-[#FEF08A] text-[#1F2937] border-b-2 border-[#D97706] px-1 py-0.5 rounded-sm font-bold">
        {highlightedSentence}
      </mark>
      {after}
    </p>
  );
}
