import { useRef } from 'react';
import { MAX_REQUIREMENT_DESCRIPTION_LENGTH } from '../utils/partyRequirements.js';

// MH-05. A row represents one dietary requirement for one subset of the party.
// IDs only stabilize React rendering: the API receives description + allergies.
export default function PartyRequirementsFields({
  requirements, onChange, showErrors = false, disabled = false,
  idPrefix = 'eh-diet', headingLevel = 2, withHeading = true,
}) {
  const Heading = `h${headingLevel}`;
  const EntryHeading = `h${withHeading ? headingLevel + 1 : headingLevel}`;
  const Wrapper = withHeading ? 'section' : 'div';
  const headingId = `${idPrefix}-title`;
  const nextId = useRef(Math.max(0, ...requirements.map((entry) => entry.id || 0)));

  function addRequirement() {
    const id = ++nextId.current;
    onChange([...requirements, { id, description: '', allergies: false }]);
  }

  function updateRequirement(id, patch) {
    onChange(requirements.map((entry) => entry.id === id ? { ...entry, ...patch } : entry));
  }

  function removeRequirement(id) {
    onChange(requirements.filter((entry) => entry.id !== id));
  }

  return (
    <Wrapper className="eh-party-requirements" aria-labelledby={withHeading ? headingId : undefined}>
      {withHeading && <>
        <div className="eh-party-requirements-heading">
          <Heading className="eh-party-title" id={headingId}>Dietary requirements &amp; allergies</Heading>
          <span className="eh-party-optional">Optional</span>
        </div>
        <p className="eh-party-explanation">Describe dietary needs and the number of guests affected.</p>
      </>}

      {requirements.length === 0 && (
        <p className="eh-party-empty">No dietary requirements added.</p>
      )}

      <div className="eh-party-entries">
        {requirements.map((entry, index) => {
          const descriptionId = `${idPrefix}-description-${entry.id}`;
          const allergyId = `${idPrefix}-allergy-${entry.id}`;
          const entryTitleId = `${idPrefix}-entry-${entry.id}`;
          const description = entry.description.trim();
          const descriptionError = !description ? 'Enter a description or remove this entry.'
            : description.length > MAX_REQUIREMENT_DESCRIPTION_LENGTH ? `Use ${MAX_REQUIREMENT_DESCRIPTION_LENGTH} characters or fewer.` : '';
          const invalidDescription = showErrors && Boolean(descriptionError);
          const invalidAllergy = showErrors && typeof entry.allergies !== 'boolean';
          return (
            <div className="eh-party-entry" key={entry.id}>
              <div className="eh-party-entry-heading">
                <EntryHeading className="eh-diet-label" id={entryTitleId}>Requirement {index + 1}</EntryHeading>
                <button type="button" className="eh-party-remove" disabled={disabled}
                  onClick={() => removeRequirement(entry.id)} aria-label={`Remove requirement ${index + 1}`}>
                  Remove
                </button>
              </div>
              <label className="eh-party-label" id={`${descriptionId}-label`} htmlFor={descriptionId}>Description</label>
              <textarea id={descriptionId} className={`eh-party-textarea${invalidDescription ? ' is-invalid' : ''}`}
                rows={2} maxLength={MAX_REQUIREMENT_DESCRIPTION_LENGTH} disabled={disabled}
                value={entry.description}
                onChange={(event) => updateRequirement(entry.id, { description: event.target.value })}
                placeholder="e.g. 1 vegan guest with a peanut allergy"
                aria-invalid={invalidDescription}
                aria-labelledby={`${entryTitleId} ${descriptionId}-label`}
                aria-describedby={invalidDescription ? `${descriptionId}-error` : undefined} />
              {invalidDescription && <span id={`${descriptionId}-error`} className="eh-party-error" role="alert">{descriptionError}</span>}
              <label className="eh-party-allergy" htmlFor={allergyId}>
                <input type="checkbox" id={allergyId} checked={Boolean(entry.allergies)} disabled={disabled}
                  aria-invalid={invalidAllergy || undefined}
                  aria-describedby={invalidAllergy ? `${allergyId}-error` : undefined}
                  onChange={(event) => updateRequirement(entry.id, { allergies: event.target.checked })} />
                <strong>Contains an allergy</strong>
              </label>
              {invalidAllergy && <span id={`${allergyId}-error`} className="eh-party-error" role="alert">Review the allergy checkbox.</span>}
            </div>
          );
        })}
      </div>

      <button type="button" className="eh-party-add" onClick={addRequirement} disabled={disabled}>
        <span aria-hidden="true">＋</span> Add dietary requirement
      </button>
    </Wrapper>
  );
}
