"use client";

import React from "react";
import Select from "@/components/ui/Select";
import { PROGRAM_MODE_SHORT_OPTIONS } from "@/lib/types/organization";

interface ClubTypeSelectorProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
}

export const CLUB_TYPE_OPTIONS = PROGRAM_MODE_SHORT_OPTIONS;

export default function ClubTypeSelector({
  value,
  onChange,
  className = "",
}: ClubTypeSelectorProps) {
  return (
    <div className={`p-4 border-b border-border ${className}`}>
      <Select
        label="Organization Mode"
        value={value}
        onChange={onChange}
        options={PROGRAM_MODE_SHORT_OPTIONS}
        width="full"
        showPlaceholder={false}
      />
    </div>
  );
}
