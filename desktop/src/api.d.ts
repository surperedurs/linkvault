declare module "api" {
  export enum SettingItemType {
    Int = 1,
    String = 2,
    Bool = 3,
    Array = 4,
    Object = 5,
  }

  export interface SettingItem {
    value: unknown;
    type: SettingItemType;
    public: boolean;
    label: string;
    description?: string;
    section?: string;
    options?: Record<string, string>;
  }

  export interface RequestFile {
    path: string;
  }

  export interface JoplinData {
    get(path: string[], query?: Record<string, unknown>): Promise<any>;
    post(path: string[], query?: Record<string, unknown> | null, body?: unknown, files?: RequestFile[]): Promise<any>;
    put(path: string[], query?: Record<string, unknown> | null, body?: unknown, files?: RequestFile[]): Promise<any>;
    delete(path: string[], query?: Record<string, unknown>): Promise<any>;
    resourcePath(resourceId: string): Promise<string>;
  }

  export type ViewHandle = string;

  export interface JoplinViewsEditors {
    register(
      id: string,
      handlers: {
        onActivationCheck: (event: { handle: ViewHandle; noteId: string | null }) => Promise<boolean>;
        onSetup: (view: ViewHandle) => Promise<void>;
      }
    ): Promise<void>;
    setHtml(view: ViewHandle, html: string): Promise<void>;
    addScript(view: ViewHandle, scriptPath: string): Promise<void>;
    onMessage(view: ViewHandle, callback: (message: any) => any | Promise<any>): Promise<void>;
    onUpdate(view: ViewHandle, callback: () => void): Promise<void>;
    postMessage(view: ViewHandle, message: unknown): Promise<void>;
  }

  export interface JoplinSettings {
    registerSection(name: string, section: { label: string; iconName?: string }): Promise<void>;
    registerSettings(settings: Record<string, SettingItem>): Promise<void>;
    value(key: string): Promise<any>;
    setValue(key: string, value: unknown): Promise<void>;
    globalValue(key: string): Promise<any>;
  }

  export interface JoplinCommands {
    register(command: { name: string; label?: string; iconName?: string; execute: (...args: any[]) => any }): Promise<void>;
    execute(name: string, ...args: any[]): Promise<any>;
  }

  export interface JoplinViewsToolbarButtons {
    create(id: string, commandName: string, location?: string): Promise<void>;
  }

  export interface JoplinViewsMenuItems {
    create(id: string, commandName: string, location?: string, options?: Record<string, unknown>): Promise<void>;
  }

  export interface JoplinPlugins {
    register(plugin: { onStart: () => Promise<void> }): Promise<void>;
  }

  export interface Joplin {
    plugins: JoplinPlugins;
    settings: JoplinSettings;
    data: JoplinData;
    commands: JoplinCommands;
    views: {
      editors: JoplinViewsEditors;
      toolbarButtons: JoplinViewsToolbarButtons;
      menuItems: JoplinViewsMenuItems;
    };
  }

  const joplin: Joplin;
  export default joplin;
}