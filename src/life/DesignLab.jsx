import React, { useState } from "react";
import { Link } from "react-router-dom";
import { LifeShell, ThemeToggleButton, useTheme } from "./ThemeProvider.jsx";
import { moduleTokens, themeTokens } from "./designTokens.js";
import {
  Button,
  DataTable,
  ListGroup,
  MetricCard,
  Modal,
  ModuleTheme,
  ProgressBar,
  ResponsiveGrid,
  SelectField,
  Stack,
  StatusBadge,
  TextField,
  WidgetCard,
} from "./components/index.js";

const previewRows = [
  { id: "sample-01", item: "Example task A", area: "Productivity", status: "Active" },
  { id: "sample-02", item: "Example goal B", area: "Health", status: "Preview" },
  { id: "sample-03", item: "Example note C", area: "Journal", status: "Draft" },
];

const previewItems = [
  {
    id: "sample-reminder",
    title: "Example reminder",
    description: "Synthetic content for component review.",
    trailing: "Today",
  },
  {
    id: "sample-checklist",
    title: "Example checklist",
    description: "No workspace or production data is loaded.",
    trailing: "2 items",
  },
];

const tableColumns = [
  { key: "item", header: "Item" },
  { key: "area", header: "Area" },
  {
    key: "status",
    header: "Status",
    render: (status) => <StatusBadge status="info">{status}</StatusBadge>,
  },
];

const colorNames = [
  ["--life-canvas", "Canvas"],
  ["--life-surface", "Surface"],
  ["--life-paper", "Paper"],
  ["--life-ink", "Ink"],
  ["--life-muted", "Muted"],
  ["--life-line", "Line"],
  ["--life-accent", "Accent"],
];

const DesignLab = () => {
  const [modalOpen, setModalOpen] = useState(false);
  const { theme } = useTheme();

  return (
    <LifeShell className="life-design-lab">
      <div className="life-container">
        <header className="life-header">
          <div className="life-brand">
            <span aria-hidden="true" className="life-brand-mark">
              L
            </span>
            <div>
              <p className="life-eyebrow">Life2.0 · development</p>
              <h1>Design Lab</h1>
            </div>
          </div>
          <Stack className="life-design-lab__header-actions" responsive>
            <Link className="life-link" to="/private">
              Private area
            </Link>
            <ThemeToggleButton
              darkLabel="Switch to dark"
              lightLabel="Switch to light"
            />
          </Stack>
        </header>

        <section className="life-design-lab__intro">
          <StatusBadge status="info">Development only</StatusBadge>
          <h2>Life2.0 Design System</h2>
          <p>
            Reusable components based on the approved v0.4 visual reference.
            Examples below use synthetic preview content only.
          </p>
        </section>

        <section className="life-section" aria-labelledby="foundations-title">
          <div className="life-section-heading">
            <div>
              <p className="life-eyebrow">D1 · foundations</p>
              <h2 id="foundations-title">Color and type</h2>
            </div>
            <span className="life-count">
              {theme === "light" ? "Light palette" : "Dark palette"}
            </span>
          </div>
          <ResponsiveGrid className="life-design-lab__foundations">
            <WidgetCard
              description="Values are sourced from the final v0.4 reference."
              title="Theme tokens"
            >
              <div className="life-color-swatches">
                {colorNames.map(([token, label]) => (
                  <div className="life-color-swatch" key={token}>
                    <span
                      aria-label={`${label} color`}
                      className="life-color-swatch__sample"
                      style={{
                        backgroundColor: themeTokens[theme][token],
                      }}
                    />
                    <span className="life-color-swatch__label">{label}</span>
                    <code>{themeTokens[theme][token]}</code>
                  </div>
                ))}
              </div>
            </WidgetCard>
            <WidgetCard
              description="Segoe UI, 13px body text, with the approved heading scale."
              title="Typography"
            >
              <div className="life-type-samples">
                <p className="life-type-samples__display">Aa</p>
                <p className="life-type-samples__heading">
                  Clear, calm, personal
                </p>
                <p>
                  Body copy stays compact and readable across the private
                  workspace.
                </p>
                <p className="life-muted">Supporting text · 12px</p>
              </div>
            </WidgetCard>
            <WidgetCard
              description="Module accents and soft surfaces from the v0.4 palette."
              title="Module themes"
            >
              <div className="life-color-swatches">
                {Object.entries(moduleTokens).map(([module, tokens]) => (
                  <div className="life-color-swatch" key={module}>
                    <span
                      aria-label={`${module} accent color`}
                      className="life-color-swatch__sample"
                      style={{ backgroundColor: tokens.accent }}
                    />
                    <span className="life-color-swatch__label">{module}</span>
                    <code>{tokens.accent} · {tokens.soft}</code>
                  </div>
                ))}
              </div>
            </WidgetCard>
          </ResponsiveGrid>
        </section>

        <section className="life-section" aria-labelledby="components-title">
          <div className="life-section-heading">
            <div>
              <p className="life-eyebrow">D3 · D4 · components</p>
              <h2 id="components-title">Controls and metrics</h2>
            </div>
          </div>
          <ResponsiveGrid>
            <WidgetCard
              description="Primary, secondary and quiet actions."
              title="Buttons"
            >
              <Stack responsive>
                <Button>Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Quiet action</Button>
                <Button disabled>Disabled</Button>
              </Stack>
            </WidgetCard>
            <WidgetCard
              description="Labelled fields with optional helper and error text."
              module="finance"
              title="Form fields"
            >
              <Stack className="life-design-lab__fields" responsive>
                <TextField
                  helperText="Synthetic preview value."
                  label="Text field"
                  placeholder="Type a sample value"
                />
                <SelectField
                  label="Select field"
                  options={[
                    { value: "overview", label: "Overview" },
                    { value: "finance", label: "Finance" },
                  ]}
                />
              </Stack>
            </WidgetCard>
            <WidgetCard
              description="Module accents remain distinct from authorization."
              module="productivity"
              title="Progress and status"
            >
              <div className="life-design-lab__status-stack">
                <ProgressBar label="Example goal progress" showValue value={72} />
                <Stack responsive>
                  <StatusBadge status="success">Complete</StatusBadge>
                  <StatusBadge status="warning">In progress</StatusBadge>
                  <StatusBadge status="neutral">Not started</StatusBadge>
                </Stack>
              </div>
            </WidgetCard>
            <MetricCard
              delta="Synthetic preview"
              label="Example metric"
              module="health"
              trend="positive"
              value="72%"
            />
            <WidgetCard
              description="Accent and soft background come from the module theme."
              module="finance"
              title="Finance module theme"
            >
              <StatusBadge status="info">Finance accent</StatusBadge>
              <p className="life-design-lab__module-note">
                The component theme does not grant module access.
              </p>
            </WidgetCard>
          </ResponsiveGrid>
        </section>

        <section className="life-section" aria-labelledby="collections-title">
          <div className="life-section-heading">
            <div>
              <p className="life-eyebrow">D5 · collections</p>
              <h2 id="collections-title">Tables, lists and dialogs</h2>
            </div>
            <Button onClick={() => setModalOpen(true)} variant="secondary">
              Open modal
            </Button>
          </div>
          <ResponsiveGrid>
            <WidgetCard
              description="Tables remain usable on narrow screens."
              title="Data table"
            >
              <DataTable
                caption="Synthetic preview data"
                columns={tableColumns}
                rows={previewRows}
              />
            </WidgetCard>
            <WidgetCard
              description="Compact rows with optional supporting content."
              title="List group"
            >
              <ListGroup items={previewItems} />
            </WidgetCard>
          </ResponsiveGrid>
        </section>

        <section className="life-section" aria-labelledby="responsive-title">
          <div className="life-section-heading">
            <div>
              <p className="life-eyebrow">D6 · responsive primitives</p>
              <h2 id="responsive-title">Responsive layout</h2>
            </div>
          </div>
          <ResponsiveGrid className="life-design-lab__responsive-samples">
            {["overview", "productivity", "health"].map((module) => (
              <ModuleTheme
                as="div"
                className="life-responsive-sample"
                key={module}
                module={module}
              >
                <span className="life-responsive-sample__dot" />
                <span>{module} layout</span>
              </ModuleTheme>
            ))}
          </ResponsiveGrid>
        </section>

        <footer className="life-footer life-design-lab__footer">
          <span>Life2.0 · v0.4 reference</span>
          <Link className="life-link" to="/private">
            Return to private area
          </Link>
        </footer>
      </div>

      <Modal
        actions={
          <Button onClick={() => setModalOpen(false)}>Close</Button>
        }
        onClose={() => setModalOpen(false)}
        open={modalOpen}
        title="Preview dialog"
      >
        <p>
          This dialog is a component preview. It contains no live workspace data.
        </p>
      </Modal>
    </LifeShell>
  );
};

export default DesignLab;
