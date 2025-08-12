/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../../../../nls.js';
import { Action2, MenuId, MenuRegistry } from '../../../../../platform/actions/common/actions.js';
import { ContextKeyExpr } from '../../../../../platform/contextkey/common/contextkey.js';
import { ServicesAccessor } from '../../../../../platform/instantiation/common/instantiation.js';
import { KeyCode } from '../../../../../base/common/keyCodes.js';
import { KeybindingWeight } from '../../../../../platform/keybinding/common/keybindingsRegistry.js';
import { INotificationService, Severity } from '../../../../../platform/notification/common/notification.js';
import { IChatService } from '../../common/chatService.js';
import { IChatSessionsService } from '../../common/chatSessionsService.js';
import { IViewsService } from '../../../services/views/common/viewsService.js';

export interface IChatSessionContext {
	sessionId: string;
	sessionType: 'editor' | 'widget';
	currentTitle: string;
	editorInput?: any;
	editorGroup?: any;
	widget?: any;
}

export interface IChatSessionEditableData {
	validationMessage: (value: string) => { content: string; severity: Severity } | null;
	placeholder?: string | null;
	startingValue?: string | null;
	onFinish: (value: string, success: boolean) => Promise<void>;
}

export interface IChatSessionRenameService {
	getEditableData(sessionId: string): IChatSessionEditableData | undefined;
	setEditable(sessionId: string, data: IChatSessionEditableData | null): Promise<void>;
	isEditable(sessionId: string | undefined): boolean;
}

class ChatSessionRenameService implements IChatSessionRenameService {
	private editable: { sessionId: string; data: IChatSessionEditableData } | undefined;

	getEditableData(sessionId: string): IChatSessionEditableData | undefined {
		return this.editable && this.editable.sessionId === sessionId ? this.editable.data : undefined;
	}

	async setEditable(sessionId: string, data: IChatSessionEditableData | null): Promise<void> {
		if (data) {
			this.editable = { sessionId, data };
		} else {
			this.editable = undefined;
		}
	}

	isEditable(sessionId: string | undefined): boolean {
		return !!this.editable && (this.editable.sessionId === sessionId || !sessionId);
	}
}

// Global instance to manage editable state
export const chatSessionRenameService = new ChatSessionRenameService();

export class RenameChatSessionAction extends Action2 {
	static readonly id = 'workbench.action.chat.renameSession';

	constructor() {
		super({
			id: RenameChatSessionAction.id,
			title: localize('renameSession', "Rename"),
			f1: false,
			category: 'Chat',
			keybinding: {
				weight: KeybindingWeight.WorkbenchContrib,
				primary: KeyCode.F2,
				when: ContextKeyExpr.equals('focusedView', 'workbench.view.chat.sessions.local')
			}
		});
	}

	async run(accessor: ServicesAccessor, context?: IChatSessionContext): Promise<void> {
		if (!context) {
			return;
		}

		const chatService = accessor.get(IChatService);
		const notificationService = accessor.get(INotificationService);
		const chatSessionsService = accessor.get(IChatSessionsService);
		const viewsService = accessor.get(IViewsService);

		try {
			// Set up inline editing data
			await chatSessionRenameService.setEditable(context.sessionId, {
				validationMessage: (value: string) => {
					if (!value || value.trim().length === 0) {
						return {
							content: localize('renameSession.emptyName', "Name cannot be empty"),
							severity: Severity.Error
						};
					}
					if (value.length > 100) {
						return {
							content: localize('renameSession.nameTooLong', "Name is too long (maximum 100 characters)"),
							severity: Severity.Error
						};
					}
					return null;
				},
				startingValue: context.currentTitle,
				onFinish: async (value: string, success: boolean) => {
					if (success && value) {
						const newTitle = value.trim();
						try {
							await chatService.setChatSessionTitle(context.sessionId, newTitle);
							notificationService.info(
								localize('renameSession.success', "Chat session renamed to '{0}'", newTitle)
							);
						} catch (error) {
							notificationService.error(
								localize('renameSession.error', "Failed to rename chat session: {0}",
									(error instanceof Error ? error.message : String(error)))
							);
						}
					}
					// Clear the editable state and refresh the view
					await chatSessionRenameService.setEditable(context.sessionId, null);
					// Trigger a refresh by getting the local view and refreshing it
					const localView = viewsService.getActiveViewWithId('workbench.view.chat.sessions.local');
					if (localView && 'refreshTree' in localView && typeof (localView as any).refreshTree === 'function') {
						(localView as any).refreshTree();
					}
				}
			});

			// Trigger initial refresh to show the inline input
			const localView = viewsService.getActiveViewWithId('workbench.view.chat.sessions.local');
			if (localView && 'refreshTree' in localView && typeof (localView as any).refreshTree === 'function') {
				(localView as any).refreshTree();
			}

		} catch (error) {
			notificationService.error(
				localize('renameSession.error', "Failed to rename chat session: {0}",
					(error instanceof Error ? error.message : String(error)))
			);
		}
	}
}

// Register the menu item - only show for local chat sessions
MenuRegistry.appendMenuItem(MenuId.ChatSessionsMenu, {
	command: {
		id: RenameChatSessionAction.id,
		title: localize('renameSession', "Rename")
	},
	group: '1_modification',
	order: 1,
	when: ContextKeyExpr.true() // Will be filtered by context menu handler
});
