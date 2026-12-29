import React from 'react';
import { Tag } from 'lucide-react';
import { TAG_COLOR_META, type TaskTag } from '../types/pomotask';

interface TaskTagBadgeProps {
  tag: TaskTag;
  compact?: boolean;
  onClick?: () => void;
  selected?: boolean;
}

export const TaskTagBadge: React.FC<TaskTagBadgeProps> = ({
  tag,
  compact = false,
  onClick,
  selected,
}) => {
  const meta = TAG_COLOR_META[tag.color] || TAG_COLOR_META.slate;
  const baseClass = `inline-flex items-center gap-1.5 rounded-md border font-medium leading-none transition-colors ${
    compact ? 'px-1.5 py-0.5 text-[11.5px]' : 'px-2 py-1 text-xs'
  } ${
    selected
      ? `${meta.solidBg} text-white border-transparent shadow-xs`
      : `${meta.bg} ${meta.text} ${meta.border}`
  }`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${baseClass} hover:opacity-90 cursor-pointer`}>
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${selected ? 'bg-white dark:bg-[#1C241F]' : meta.dot}`}
        />
        <span className="truncate max-w-[140px]">{tag.name}</span>
      </button>
    );
  }

  return (
    <span className={baseClass}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dot}`} />
      <span className="truncate max-w-[130px]">{tag.name}</span>
    </span>
  );
};

interface TaskTagListProps {
  tagIds?: string[];
  allTags?: TaskTag[];
  tags?: TaskTag[];
  compact?: boolean;
  maxVisible?: number;
}

export const TaskTagList: React.FC<TaskTagListProps> = ({
  tagIds,
  allTags,
  tags,
  compact = true,
  maxVisible = 4,
}) => {
  const catalog = allTags ?? tags ?? [];
  if (!tagIds || tagIds.length === 0 || catalog.length === 0) return null;
  const resolved = tagIds
    .map((id) => catalog.find((t) => t.id === id))
    .filter((t): t is TaskTag => Boolean(t));

  if (resolved.length === 0) return null;

  const visible = resolved.slice(0, maxVisible);
  const extra = resolved.length - visible.length;

  return (
    <div className="flex flex-wrap items-center gap-1">
      {visible.map((tag) => (
        <TaskTagBadge key={tag.id} tag={tag} compact={compact} />
      ))}
      {extra > 0 && (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11.5px] font-mono font-medium text-[#364038] dark:text-[#B9C5BB] bg-[#EFECE4] dark:bg-[#232D27] rounded-md">
          <Tag className="w-2.5 h-2.5" />+{extra}
        </span>
      )}
    </div>
  );
};
