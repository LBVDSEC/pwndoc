// CUSTOM ADDITION
// html2ooxml puts every ordered list on numId 2, so all ordered lists in a report share one
// counter (1-3 in one finding, 4-6 in the next). Give each list its own w:num that restarts at 1.
// A list ends at the first paragraph without numbering; bullet items (other numIds) inside an
// ordered list do not end it.

const ORDERED_NUM_ID = '2';

function restartOrderedLists(documentXml, numberingXml) {
    if (!documentXml || !numberingXml)
        return { documentXml, numberingXml };

    const orderedNum = numberingXml.match(new RegExp(`<w:num w:numId="${ORDERED_NUM_ID}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"\\s*/>`));
    if (!orderedNum)
        return { documentXml, numberingXml };
    const abstractId = orderedNum[1];

    let nextId = Math.max(...[...numberingXml.matchAll(/<w:num w:numId="(\d+)"/g)].map(m => parseInt(m[1], 10))) + 1;
    const newIds = [];
    let currentId = null;

    const out = documentXml.replace(/<w:p[ >][\s\S]*?<\/w:p>/g, (paragraph) => {
        const numId = paragraph.match(/<w:numId w:val="(\d+)"\s*\/>/);
        if (!numId) {
            currentId = null;
            return paragraph;
        }
        if (numId[1] !== ORDERED_NUM_ID)
            return paragraph;
        if (currentId === null) {
            currentId = nextId++;
            newIds.push(currentId);
        }
        return paragraph.replace(numId[0], `<w:numId w:val="${currentId}"/>`);
    });

    if (newIds.length === 0)
        return { documentXml, numberingXml };

    const overrides = Array.from({ length: 9 }, (_, lvl) => `<w:lvlOverride w:ilvl="${lvl}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('');
    const nums = newIds.map(id => `<w:num w:numId="${id}"><w:abstractNumId w:val="${abstractId}"/>${overrides}</w:num>`).join('');
    const end = numberingXml.lastIndexOf('</w:numbering>');
    return {
        documentXml: out,
        numberingXml: numberingXml.slice(0, end) + nums + numberingXml.slice(end)
    };
}

// Apply to a rendered docxtemplater zip (PizZip)
function restartOrderedListsInZip(zip) {
    if (!zip || typeof zip.file !== 'function')
        return;
    const doc = zip.file('word/document.xml');
    const num = zip.file('word/numbering.xml');
    if (!doc || !num)
        return;
    const result = restartOrderedLists(doc.asText(), num.asText());
    zip.file('word/document.xml', result.documentXml);
    zip.file('word/numbering.xml', result.numberingXml);
}

module.exports = { restartOrderedLists, restartOrderedListsInZip };
