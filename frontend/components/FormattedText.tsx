import React from 'react';

/**
 * Render a message with simple inline formatting (**bold**, *italic*, `code`)
 * without allowing raw HTML through. We split the text into plain / styled
 * runs and output React elements — never dangerouslySetInnerHTML, so a reply
 * like `<script>` renders as the literal characters.
 */
export function FormattedText({ text }: { text: string }) {
    const parts: React.ReactNode[] = [];
    // Match **bold**, *italic* (not spanning newlines), or `code`.
    const re = /(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)|(`([^`\n]+)`)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    let key = 0;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) parts.push(text.slice(last, m.index));
        if (m[1]) parts.push(<strong key={key++}>{m[2]}</strong>);
        else if (m[3]) parts.push(<em key={key++}>{m[4]}</em>);
        else if (m[5])
            parts.push(
                <code key={key++} className="rounded bg-neutral-200 px-1 text-xs dark:bg-neutral-700">
                    {m[6]}
                </code>,
            );
        last = m.index + m[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return <span className="whitespace-pre-wrap">{parts}</span>;
}
