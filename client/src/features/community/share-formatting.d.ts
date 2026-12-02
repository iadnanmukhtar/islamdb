type TextEdit = {start:number; end:number; text:string; selectStart:number; selectEnd:number};
export const shortcuts: {
  install(editor:HTMLTextAreaElement,enabled:()=>boolean,closeSuggestions:()=>void):void;
  replacement(value:string,start:number,end:number,marker:string):TextEdit|null;
};
