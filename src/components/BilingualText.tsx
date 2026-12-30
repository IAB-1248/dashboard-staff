import React from 'react';

/**
 * Splits a bilingual label formatted as "Bahasa Melayu (English Term)"
 * and renders the trailing English parenthetical part in italics.
 */
export function splitBilingualParts(text: string): {
  primary: string;
  secondaryItalic: string;
} {
  const trimmed = (text || '').trim();
  if (!trimmed) return { primary: '', secondaryItalic: '' };
  const match = /^(.*?)\s*(\([^()]+\))$/.exec(trimmed);
  if (match && match[1].trim()) {
    return {
      primary: match[1].trim(),
      secondaryItalic: match[2].trim(),
    };
  }
  return { primary: trimmed, secondaryItalic: '' };
}

interface BilingualTextProps {
  text: string;
  italicClassName?: string;
  breakLine?: boolean;
}

export const BilingualText: React.FC<BilingualTextProps> = ({
  text,
  italicClassName = 'italic font-normal opacity-85',
  breakLine = false,
}) => {
  const { primary, secondaryItalic } = splitBilingualParts(text);
  if (!secondaryItalic) {
    return <>{primary}</>;
  }
  return (
    <>
      <span>{primary}</span>
      {breakLine ? <br /> : ' '}
      <span className={italicClassName}>{secondaryItalic}</span>
    </>
  );
};
