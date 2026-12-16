import { AGENDA_KINDS, type AgendaKind, INITIAL_LAYOUT, MEETING_ROOM_KINDS } from '@empresa/core';
import { useState } from 'react';
import { useSimStore } from '../../bridge/sim-store.ts';
import { simulationHost } from '../../bridge/simulation-host.ts';
import { useUiStore } from '../../bridge/ui-store.ts';
import { dateFieldOf, simMinuteFromFields } from '../../calendar/wall-clock.ts';
import { Field, Modal } from '../shared/Modal.tsx';
import { suggestTime } from '../shared/time.ts';
import { btn, btnPrimary, describeError, input } from '../shared/ui.tsx';
import { AGENDA_KIND_LABEL, roomName } from '../theme/labels.ts';

const BOOKABLE_ROOMS = INITIAL_LAYOUT.rooms.filter((r) =>
  (MEETING_ROOM_KINDS as readonly string[]).includes(r.kind),
);
const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

/** The director's own event (day-to-day appointment), registered by hand. */
export function EventModal({ day }: { day: number | null }) {
  const startDate = useSimStore((s) => s.startDate);
  const minute = useSimStore((s) => s.minute);
  const today = useSimStore((s) => s.day);
  const employees = useSimStore((s) => s.employees);
  const staff = employees.filter((e) => e.employment === 'STAFF' && !e.departing);
  const close = () => useUiStore.getState().openModal(null);

  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<AgendaKind>('EVENT');
  const [date, setDate] = useState(() =>
    dateFieldOf(startDate, (day ?? today) * 1440 + (minute % 1440)),
  );
  const [time, setTime] = useState(() => suggestTime(startDate, minute, 30));
  const [duration, setDuration] = useState(30);
  const [roomId, setRoomId] = useState('');
  const [location, setLocation] = useState('');
  const [link, setLink] = useState('');
  const [notes, setNotes] = useState('');
  const [people, setPeople] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const start = simMinuteFromFields(startDate, date, time);
    if (start === null) return setError('Data ou horário inválido.');
    const r = simulationHost.dispatch({
      type: 'AddAgendaItem',
      title,
      kind,
      startMinute: start,
      durationMinutes: kind === 'REMINDER' ? 0 : duration,
      roomId: roomId || null,
      location: roomId ? null : location || null,
      participantIds: roomId ? people : [],
      notes,
      link: link || null,
    });
    if (!r.ok) return setError(describeError(r.error));
    close();
  };

  return (
    <Modal title="Novo evento" onClose={close} testId="event-modal">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Título">
          <input
            data-testid="event-title"
            className={input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Reunião com cliente, dentista, entrega…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Tipo">
            <select
              data-testid="event-kind"
              className={input}
              value={kind}
              onChange={(e) => setKind(e.target.value as AgendaKind)}
            >
              {AGENDA_KINDS.map((k) => (
                <option key={k} value={k}>
                  {AGENDA_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data">
            <input
              data-testid="event-date"
              type="date"
              className={input}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Início">
            <input
              data-testid="event-time"
              type="time"
              className={input}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </Field>
          <Field label="Duração">
            <select
              data-testid="event-duration"
              className={input}
              value={duration}
              disabled={kind === 'REMINDER'}
              onChange={(e) => setDuration(Number(e.target.value))}
            >
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d < 60 ? `${d} min` : `${d / 60} h`}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Onde">
          <select
            data-testid="event-room"
            className={input}
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
          >
            <option value="">Fora do escritório / online</option>
            {BOOKABLE_ROOMS.map((r) => (
              <option key={r.id} value={r.id}>
                No escritório: {roomName(r.id)}
              </option>
            ))}
          </select>
        </Field>
        {!roomId && (
          <Field label="Local (opcional)">
            <input
              data-testid="event-location"
              className={input}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Endereço, cidade, “online”…"
            />
          </Field>
        )}
        {roomId && staff.length > 0 && (
          <fieldset className="rounded-lg border border-line p-2">
            <legend className="px-1 text-[11px] text-ink-soft">
              Participantes — a secretária chama na hora
            </legend>
            <div className="grid max-h-28 grid-cols-2 gap-x-2 overflow-y-auto text-[11px]">
              {staff.map((e) => (
                <label key={e.id} className="flex items-center gap-1 truncate">
                  <input
                    type="checkbox"
                    data-testid={`event-person-${e.id}`}
                    checked={people.includes(e.id)}
                    onChange={(ev) =>
                      setPeople((p) =>
                        ev.target.checked ? [...p, e.id] : p.filter((x) => x !== e.id),
                      )
                    }
                  />
                  {e.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Field label="Link (Meet, Teams, documento…)">
          <input
            data-testid="event-link"
            type="url"
            className={input}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
          />
        </Field>
        <Field label="Notas">
          <textarea
            data-testid="event-notes"
            className={`${input} h-16 resize-none`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        {error && (
          <p data-testid="event-error" className="text-xs text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn} onClick={close}>
            Cancelar
          </button>
          <button type="submit" data-testid="event-submit" className={btnPrimary}>
            Salvar evento
          </button>
        </div>
      </form>
    </Modal>
  );
}
