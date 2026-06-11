Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

currentDir = FSO.GetParentFolderName(WScript.ScriptFullName)
cmd = "cmd /c cd /d """ & currentDir & """ && npm run dev"

' 0 = hidden window, False = do not wait
WshShell.Run cmd, 0, False
