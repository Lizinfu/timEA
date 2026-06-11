Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

currentDir = FSO.GetParentFolderName(WScript.ScriptFullName)
localAppExe = WshShell.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\timea\timea.exe"
distExe = currentDir & "\dist\win-unpacked\timea.exe"

If FSO.FileExists(distExe) Then
  targetExe = distExe
ElseIf FSO.FileExists(localAppExe) Then
  targetExe = localAppExe
Else
  msg = "Cannot find release executable." & vbCrLf & vbCrLf & _
        "Tried:" & vbCrLf & _
        "1) " & distExe & vbCrLf & _
        "2) " & localAppExe & vbCrLf & vbCrLf & _
        "Please install build:win or generate build:unpack first." & vbCrLf & vbCrLf & _
        "Quick fix:" & vbCrLf & _
        "- In source project mode, run: npm run build:unpack" & vbCrLf & _
        "- Then retry release launcher."
  MsgBox msg, 48, "timEa launcher"
  WScript.Quit 1
End If

' 0 = hidden window, False = do not wait
WshShell.Run """" & targetExe & """", 0, False
