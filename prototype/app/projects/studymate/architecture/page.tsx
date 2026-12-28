"use client";

import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ArchitectureWorkspace, ComponentList } from "@/components/architecture/ArchitectureWorkspace";

export default function ArchitecturePage() {
  const [selected, setSelected] = useState<string | null>("CMP-004");
  return (
    <AppShell
      scenario="Architecture · Checkpoint 3 waiting"
      stage={{ done: 2, waiting: true }}
      sectionNav={<ComponentList selected={selected} onSelect={setSelected} />}
    >
      <ArchitectureWorkspace selected={selected} setSelected={setSelected} />
    </AppShell>
  );
}
