"use client";

import { useMemo } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { Vimirror } from "./vim/Vimirror";

type TodoEditorProps = {
  initialText?: string;
};

export default function TodoEditor({ initialText = "" }: TodoEditorProps) {
  const content = useMemo(() => {
    if (!initialText) {
      return {
        type: 'doc',
        content: [
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [
                  {
                    type: 'paragraph',
                    content: []
                  }
                ]
              }
            ]
          }
        ]
      };
    }
    
    // Convert plain text lines to task list items
    // Lines starting with "- [ ]" or "- [x]" become tasks
    // Other lines become regular paragraphs
    const lines = initialText.split(/\n/);
    const taskItems: JSONContent[] = [];
    const paragraphs: JSONContent[] = [];
    
    for (const line of lines) {
      const trimmed = line.trim();
      // Check for checkbox format: "- [ ]" or "- [x]" or "[ ]" or "[x]"
      const checkboxMatch = trimmed.match(/^[-*]?\s*\[([ xX])\]\s*(.*)$/);
      
      if (checkboxMatch) {
        const isChecked = checkboxMatch[1].toLowerCase() === 'x';
        const taskText = checkboxMatch[2].trim();
        
        // Create task item with paragraph content
        const paragraphContent = taskText ? [
          {
            type: 'text',
            text: taskText
          }
        ] : [];
        
        taskItems.push({
          type: 'taskItem',
          attrs: { checked: isChecked },
          content: [
            {
              type: 'paragraph',
              content: paragraphContent
            }
          ]
        });
      } else if (trimmed) {
        // Regular paragraph
        paragraphs.push({
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: trimmed
            }
          ]
        });
      }
    }
    
    const content: JSONContent[] = [];
    
    // If we have task items, add them as a task list
    if (taskItems.length > 0) {
      content.push({
        type: 'taskList',
        content: taskItems
      });
    }
    
    // Add regular paragraphs after task list
    if (paragraphs.length > 0) {
      content.push(...paragraphs);
    }
    
    // If no content, add empty task list
    if (content.length === 0) {
      content.push({
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [
              {
                type: 'paragraph',
                content: []
              }
            ]
          }
        ]
      });
    }
    
    return {
      type: 'doc',
      content
    };
  }, [initialText]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Disable the default bulletList to avoid conflicts
        bulletList: false,
      }),
      TaskList.configure({
        HTMLAttributes: {
          class: 'task-list',
        },
      }),
      TaskItem.configure({
        HTMLAttributes: {
          class: 'task-item',
        },
        nested: true,
      }),
      Vimirror,
    ],
    content,
    editorProps: {
      attributes: {
        class: "ProseMirror",
      },
    },
    autofocus: true,
    immediatelyRender: false,
  });

  return (
    <div className="pm-editor todo-editor">
      <EditorContent editor={editor} />
    </div>
  );
}

