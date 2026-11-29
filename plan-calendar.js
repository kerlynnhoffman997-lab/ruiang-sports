function createPlanCalendar({id,title,description = '',start,end,reminderMinutes = null}) {
  function dateTime(date) {
    const iso = date.toISOString();
    if (iso.length !== 24) throw new RangeError('Calendar dates must have a four-digit year.');
    return iso.slice(0,19).replace(/[-:]/g,'')+'Z';
  }

  function escapeText(value) {
    return String(value)
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
      .replace(/[\\,;]/g,'\\$&')
      .replace(/\r\n?|\n/g,'\\n');
  }

  // Count bytes and keep each UTF-8 character intact when folding content lines.
  const encoder = new TextEncoder();
  function foldLine(line) {
    let folded = '';
    let bytes = 0;
    for (const character of line) {
      const size = encoder.encode(character).length;
      if (bytes+size > 75) {
        folded += '\r\n ';
        bytes = 1;
      }
      folded += character;
      bytes += size;
    }
    return folded;
  }

  const startTime = dateTime(start);
  const endTime = dateTime(end);
  if (endTime <= startTime) throw new RangeError('The calendar event must end after it starts.');

  const summary = escapeText(title);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ruiang//Training Plan//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:'+escapeText(id)+'@ruiang-sports',
    'DTSTAMP:'+dateTime(new Date()),
    'DTSTART:'+startTime,
    'DTEND:'+endTime,
    'SUMMARY:'+summary,
    'DESCRIPTION:'+escapeText(description),
  ];
  if (reminderMinutes !== null) {
    if (!Number.isSafeInteger(reminderMinutes) || reminderMinutes < 0) {
      throw new RangeError('Calendar reminders require a non-negative whole number of minutes.');
    }
    const duration = (reminderMinutes ? '-' : '')+'PT'+reminderMinutes+'M';
    lines.push('BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:'+duration,'DESCRIPTION:'+summary,'END:VALARM');
  }
  lines.push('END:VEVENT','END:VCALENDAR');
  return lines.map(foldLine).join('\r\n')+'\r\n';
}
